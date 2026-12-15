const router = require('express').Router();
const mongoose = require('mongoose');
const Branch = require('../models/Branch');
const Court = require('../models/Court');
const Booking = require('../models/Booking');
const Product = require('../models/Product');
const User = require('../models/User');
const { requireLogin, wrap } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const booking = require('../services/bookingService');
const matchSvc = require('../services/matchService');
const T = require('../utils/time');
const C = require('../config/constants');

router.get('/', wrap(async (req, res) => {
  const tour = require('../services/tournamentService');
  const [courts, branches, tournaments, coachCount] = await Promise.all([
    Court.find({ status: 'active' }).select('sport indoor pricePerHour').lean(),
    Branch.find().sort({ name: 1 }).lean(),
    tour.listTournaments(),
    require('../models/Coach').countDocuments({ status: 'approved' })
  ]);
  const active = tournaments.filter((t) => t.state.key !== 'finished');
  const hero = active.find((t) => t.featured) || active[0] || null;
  const bySport = Object.keys(C.SPORTS).map((k) => {
    const list = courts.filter((c) => c.sport === k);
    return { key: k, label: C.SPORTS[k], count: list.length, from: Math.min(...list.map((c) => c.pricePerHour)), indoor: list.filter((c) => c.indoor).length };
  });
  res.render('index', { title: 'CourtHub', courtCount: courts.length, branches, hero, upcoming: active.filter((t) => t !== hero).slice(0, 3), bySport, coachCount });
}));

// Danh sách sân: lọc nhiều lựa chọn (bên trái) + sắp xếp
const asList = (v) => [].concat(v || []).map(String).filter(Boolean);
router.get('/courts', wrap(async (req, res) => {
  const branches = await Branch.find().sort({ name: 1 }).lean();
  const q = {
    sport: asList(req.query.sport).filter((s) => C.SPORTS[s]),
    branch: asList(req.query.branch).filter((b) => mongoose.isValidObjectId(b)),
    type: asList(req.query.type).filter((t) => ['indoor', 'outdoor'].includes(t)),
    sort: ['price-asc', 'price-desc', 'name'].includes(req.query.sort) ? req.query.sort : 'featured'
  };
  const filter = { status: 'active' };
  if (q.sport.length) filter.sport = { $in: q.sport };
  if (q.branch.length) filter.branch = { $in: q.branch };
  if (q.type.length === 1) filter.indoor = q.type[0] === 'indoor';
  const courts = await Court.find(filter).populate('branch').lean();
  const byName = (a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true });
  const sorters = {
    featured: (a, b) => Object.keys(C.SPORTS).indexOf(a.sport) - Object.keys(C.SPORTS).indexOf(b.sport) || byName(a, b),
    'price-asc': (a, b) => a.pricePerHour - b.pricePerHour || byName(a, b),
    'price-desc': (a, b) => b.pricePerHour - a.pricePerHour || byName(a, b),
    name: byName
  };
  courts.sort(sorters[q.sort]);
  const total = await Court.countDocuments({ status: 'active' });
  res.render('courts/list', { title: 'Danh sách sân', courts, branches, q, total });
}));

router.get('/courts/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Không tìm thấy sân');
  const court = await Court.findById(req.params.id).populate('branch').lean();
  if (!court || court.status !== 'active') throw new HttpError(404, 'Không tìm thấy sân');
  const today = T.nowVN().date;
  // Nếu không chọn ngày và sân đã sắp đóng cửa, mở sẵn ngày mai cho tiện
  const lateToday = T.nowVN().hour >= court.closeHour - 1;
  const date = T.isValidDate(req.query.date) && req.query.date >= today ? req.query.date : (lateToday ? T.addDays(today, 1) : today);
  const days = Array.from({ length: 10 }, (_, i) => {
    const d = T.addDays(today, i);
    return { date: d, label: i === 0 ? 'Hôm nay' : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][T.dayOfWeek(d)], day: d.slice(8) + '/' + d.slice(5, 7) };
  });
  res.render('courts/detail', { title: court.name, court, date, days });
}));

router.get('/board', wrap(async (req, res) => {
  const branches = await Branch.find().sort({ name: 1 }).lean();
  const now = T.nowVN();
  const today = now.hour >= 21 ? T.addDays(now.date, 1) : now.date;   // đã khuya thì mở sẵn ngày mai
  res.render('board', { title: 'Bảng giờ', branches, today, maxDate: T.addDays(today, C.MAX_DAYS_AHEAD) });
}));

router.get('/bookings/mine', requireLogin, wrap(async (req, res) => {
  const list = await booking.listMyBookings(req.session.user.id);
  const mineIds = list.filter((b) => b.status === 'confirmed').map((b) => b._id);
  const { Match } = require('../models');
  const matches = await Match.find({ booking: { $in: mineIds } }).select('booking').lean();
  const withMatch = new Set(matches.map((m) => String(m.booking)));
  const [regs, lessons] = await Promise.all([
    require('../services/tournamentService').myRegistrations(req.session.user.id),
    require('../services/coachService').mySessions(req.session.user.id)
  ]);
  const reservations = await require('../services/shopService').myReservations(req.session.user.id);

  // Gộp các giờ đặt liền nhau (cùng group) thành một lượt, rồi tách Sắp tới / Đã qua.
  const groups = new Map();
  for (const b of list) {
    const key = b.group || String(b._id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...b, hasMatch: withMatch.has(String(b._id)) });
  }
  const now = Date.now();
  const upcoming = [], past = [];
  for (const items of groups.values()) {
    items.sort((a, b) => a.startHour - b.startHour);
    const f = items[0], last = items[items.length - 1];
    const g = {
      ...f, items, from: f.startHour, to: last.startHour + 1,
      price: items.reduce((s, x) => s + (x.price || 0), 0),
      isGroup: items.length > 1,
      canCancel: items.every((x) => x.canCancel),
      hasMatch: items.some((x) => x.hasMatch)
    };
    const ended = T.slotStart(f.date, g.to).getTime() <= now;
    if (['pending', 'confirmed'].includes(f.status) && !ended) upcoming.push(g); else past.push(g);
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.from - b.from);
  past.sort((a, b) => b.date.localeCompare(a.date) || b.from - a.from);

  res.render('bookings/mine', { title: 'Lịch của tôi', upcoming, past, regs, lessons, reservations, nowDate: T.nowVN().date, levels: C.LEVELS });
}));

router.get('/bookings/:id/checkout', requireLogin, wrap(async (req, res) => {
  await booking.expireHolds();
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Không tìm thấy lượt đặt');
  const b = await Booking.findOne({ _id: req.params.id, user: req.session.user.id }).populate({ path: 'court', populate: { path: 'branch' } }).lean();
  if (!b) throw new HttpError(404, 'Không tìm thấy lượt đặt');
  const items = b.group ? await Booking.find({ group: b.group, user: req.session.user.id }).sort({ startHour: 1 }).lean() : [b];
  const from = items[0].startHour, to = items[items.length - 1].startHour + 1;
  const total = items.reduce((s, x) => s + x.price, 0);
  // Trạng thái chung: còn giữ chỗ nếu có giờ pending; đã xác nhận nếu tất cả confirmed
  const status = items.some((x) => x.status === 'pending') ? 'pending' : items.every((x) => x.status === 'confirmed') ? 'confirmed' : items[0].status;
  const code = items.find((x) => x.code)?.code || null;
  const qrSvg = status === 'confirmed' && code
    ? await require('qrcode').toString(`COURTHUB:${code}`, { type: 'svg', margin: 1, color: { dark: '#172014', light: '#ffffff' } })
    : null;
  const checkedIn = items.some((x) => x.checkedInAt);
  res.render('bookings/checkout', { title: status === 'confirmed' ? 'Mã đặt sân' : 'Thanh toán', qrSvg, b: { ...b, code, checkedIn, status, expiresAt: items.find((x) => x.expiresAt)?.expiresAt || b.expiresAt, startHour: from, endHour: to, price: total } });
}));

router.get('/matches', wrap(async (req, res) => {
  const userId = req.session.user?.id;
  const sport = C.SPORTS[req.query.sport] ? req.query.sport : '';
  const matches = await matchSvc.listOpenMatches({ sport: sport || undefined, userId });
  res.render('matches/list', { title: 'Kèo ghép', matches, sport, levels: C.LEVELS });
}));

router.get('/shop', wrap(async (req, res) => {
  const all = await Product.find().sort({ price: 1 }).lean();
  const brands = [...new Set(all.map((p) => p.brand))].sort();
  const q = { sport: ['badminton', 'pickleball'].includes(req.query.sport) ? req.query.sport : '', brand: brands.includes(req.query.brand) ? req.query.brand : '' };
  const products = all.filter((p) => (!q.sport || p.sport === q.sport) && (!q.brand || p.brand === q.brand));
  const branches = await Branch.find().sort({ name: 1 }).lean();
  res.render('shop/index', { title: 'Cửa hàng vợt', products, all, brands, q, branches, levels: C.LEVELS, styles: C.STYLES });
}));

module.exports = router;
