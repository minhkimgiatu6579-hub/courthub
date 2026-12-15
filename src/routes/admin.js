const router = require('express').Router();
const mongoose = require('mongoose');
const Branch = require('../models/Branch');
const Court = require('../models/Court');
const Booking = require('../models/Booking');
const { requireAdmin, wrap } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const booking = require('../services/bookingService');
const T = require('../utils/time');
const C = require('../config/constants');

router.use(requireAdmin);

router.get('/', (req, res) => res.render('admin/dashboard', { title: 'Dashboard' }));

router.get('/courts', wrap(async (req, res) => {
  const courts = await Court.find().populate('branch').lean();
  courts.sort((a, b) => a.branch.name.localeCompare(b.branch.name) || a.sport.localeCompare(b.sport) || a.name.localeCompare(b.name, 'vi', { numeric: true }));
  res.render('admin/courts', { title: 'Quản lý sân', courts });
}));

const emptyCourt = { name: '', sport: 'badminton', indoor: true, pricePerHour: 80000, peakPrice: 120000, openHour: 6, closeHour: 22, image: '/images/badminton.svg' };

router.get('/courts/new', wrap(async (req, res) => {
  res.render('admin/court-form', { title: 'Thêm sân', court: emptyCourt, branches: await Branch.find().lean(), isNew: true, error: null });
}));

function parseCourt(body) {
  const num = (v) => Number(v);
  const c = {
    name: String(body.name || '').trim(), branch: body.branch, sport: body.sport,
    indoor: body.indoor === 'on', pricePerHour: num(body.pricePerHour), peakPrice: num(body.peakPrice),
    openHour: num(body.openHour), closeHour: num(body.closeHour),
    image: String(body.image || '').trim() || `/images/${body.sport}.svg`
  };
  if (c.name.length < 2) return { error: 'Vui lòng nhập tên sân' };
  if (!mongoose.isValidObjectId(c.branch)) return { error: 'Vui lòng chọn chi nhánh' };
  if (!C.SPORTS[c.sport]) return { error: 'Môn thể thao không hợp lệ' };
  if (!(c.pricePerHour >= 0) || !(c.peakPrice >= 0)) return { error: 'Giá không hợp lệ' };
  if (!(c.openHour >= 0 && c.closeHour <= 24 && c.openHour < c.closeHour)) return { error: 'Giờ mở/đóng cửa không hợp lệ' };
  return { court: c };
}

router.post('/courts', wrap(async (req, res) => {
  const r = parseCourt(req.body);
  if (r.error) return res.status(400).render('admin/court-form', { title: 'Thêm sân', court: { ...emptyCourt, ...req.body, indoor: req.body.indoor === 'on' }, branches: await Branch.find().lean(), isNew: true, error: r.error });
  await Court.create(r.court);
  res.redirect('/admin/courts');
}));

router.get('/courts/:id/edit', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Không tìm thấy sân');
  const court = await Court.findById(req.params.id).lean();
  if (!court) throw new HttpError(404, 'Không tìm thấy sân');
  res.render('admin/court-form', { title: 'Sửa sân', court, branches: await Branch.find().lean(), isNew: false, error: null });
}));

router.post('/courts/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Không tìm thấy sân');
  const r = parseCourt(req.body);
  if (r.error) return res.status(400).render('admin/court-form', { title: 'Sửa sân', court: { _id: req.params.id, ...req.body, indoor: req.body.indoor === 'on' }, branches: await Branch.find().lean(), isNew: false, error: r.error });
  await Court.findByIdAndUpdate(req.params.id, r.court);
  res.redirect('/admin/courts');
}));

// Ẩn/hiện thay vì xóa, để giữ lịch sử các lượt đặt cũ.
router.post('/courts/:id/toggle', wrap(async (req, res) => {
  const c = await Court.findById(req.params.id);
  if (!c) throw new HttpError(404, 'Không tìm thấy sân');
  c.status = c.status === 'active' ? 'hidden' : 'active';
  await c.save();
  res.redirect('/admin/courts');
}));

router.get('/bookings', wrap(async (req, res) => {
  await booking.expireHolds();
  const date = T.isValidDate(req.query.date) ? req.query.date : '';
  const filter = date ? { date } : { date: { $gte: T.addDays(T.nowVN().date, -3) } };
  const list = await Booking.find(filter).populate('user', 'name email').populate({ path: 'court', populate: { path: 'branch' } })
    .sort({ date: 1, startHour: 1 }).limit(300).lean();
  res.render('admin/bookings', { title: 'Tất cả lượt đặt', list, date });
}));

// ---------- Giải đấu ----------
const Tournament = require('../models/Tournament');
const tour = require('../services/tournamentService');

router.get('/tournaments', wrap(async (req, res) => {
  res.render('admin/tournaments', { title: 'Quản lý giải đấu', list: await tour.listTournaments() });
}));

const emptyTour = { name: '', sport: 'badminton', internal: true, featured: false, format: '', level: 'open', teamSize: 2, maxTeams: 16, fee: 200000, prize: '', description: '', startDate: '', endDate: '', regDeadline: '' };

function parseTour(b) {
  const t = {
    name: String(b.name || '').trim(), sport: b.sport, branch: b.branch, internal: b.internal === 'on', featured: b.featured === 'on',
    format: String(b.format || '').trim(), level: b.level, teamSize: Number(b.teamSize), maxTeams: Number(b.maxTeams), fee: Number(b.fee) || 0,
    prize: String(b.prize || '').trim(), description: String(b.description || '').trim(), startDate: b.startDate, endDate: b.endDate, regDeadline: b.regDeadline
  };
  if (t.name.length < 3) return { error: 'Tên giải cần ít nhất 3 ký tự' };
  if (!C.SPORTS[t.sport]) return { error: 'Môn không hợp lệ' };
  if (!mongoose.isValidObjectId(t.branch)) return { error: 'Chọn chi nhánh' };
  if (![t.startDate, t.endDate, t.regDeadline].every(T.isValidDate)) return { error: 'Ngày không hợp lệ' };
  if (!(t.regDeadline < t.startDate && t.startDate <= t.endDate)) return { error: 'Hạn đăng ký phải trước ngày khai mạc, và khai mạc không sau bế mạc' };
  if (!(t.maxTeams >= 2 && t.teamSize >= 1)) return { error: 'Số đội tối thiểu 2, mỗi đội ít nhất 1 người' };
  return { t };
}

router.get('/tournaments/new', wrap(async (req, res) => {
  res.render('admin/tournament-form', { title: 'Tạo giải đấu', t: emptyTour, branches: await Branch.find().lean(), isNew: true, error: null });
}));

router.post('/tournaments', wrap(async (req, res) => {
  const r = parseTour(req.body);
  if (r.error) return res.status(400).render('admin/tournament-form', { title: 'Tạo giải đấu', t: { ...emptyTour, ...req.body }, branches: await Branch.find().lean(), isNew: true, error: r.error });
  let slug = tour.slugify(r.t.name) || 'giai-dau';
  if (await Tournament.exists({ slug })) slug += '-' + Date.now().toString(36);
  if (r.t.featured) await Tournament.updateMany({}, { $set: { featured: false } });
  await Tournament.create({ ...r.t, slug, image: `/images/${r.t.sport}.svg` });
  req.flash('success', 'Đã tạo giải đấu.');
  res.redirect('/admin/tournaments');
}));

router.get('/tournaments/:id/edit', wrap(async (req, res) => {
  const t = mongoose.isValidObjectId(req.params.id) && await Tournament.findById(req.params.id).lean();
  if (!t) throw new HttpError(404, 'Không tìm thấy giải');
  res.render('admin/tournament-form', { title: 'Sửa giải đấu', t, branches: await Branch.find().lean(), isNew: false, error: null });
}));

router.post('/tournaments/:id', wrap(async (req, res) => {
  const t = mongoose.isValidObjectId(req.params.id) && await Tournament.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Không tìm thấy giải');
  const r = parseTour(req.body);
  if (!r.error && r.t.maxTeams < t.teamsCount) r.error = `Đã có ${t.teamsCount} đội đăng ký, không giảm số đội tối đa thấp hơn được`;
  if (r.error) return res.status(400).render('admin/tournament-form', { title: 'Sửa giải đấu', t: { _id: t._id, ...req.body }, branches: await Branch.find().lean(), isNew: false, error: r.error });
  if (r.t.featured) await Tournament.updateMany({ _id: { $ne: t._id } }, { $set: { featured: false } });
  Object.assign(t, r.t);
  await t.save();
  req.flash('success', 'Đã lưu giải đấu.');
  res.redirect('/admin/tournaments');
}));

// ---------- Huấn luyện viên ----------
const Coach = require('../models/Coach');

router.get('/coaches', wrap(async (req, res) => {
  const list = await Coach.find().populate('branch').populate('user', 'email').sort({ status: 1, createdAt: -1 }).lean();
  res.render('admin/coaches', { title: 'Duyệt huấn luyện viên', list });
}));

router.post('/coaches/:id/:act', wrap(async (req, res) => {
  const status = { approve: 'approved', reject: 'rejected' }[req.params.act];
  if (!status || !mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Yêu cầu không hợp lệ');
  await Coach.updateOne({ _id: req.params.id }, { $set: { status } });
  req.flash('success', status === 'approved' ? 'Đã duyệt huấn luyện viên.' : 'Đã từ chối hồ sơ.');
  res.redirect('/admin/coaches');
}));

// ---------- Check-in tại quầy ----------
router.get('/checkin', wrap(async (req, res) => {
  let result = null, error = null;
  if (req.query.code) {
    try { result = await booking.findByCode(req.query.code); } catch (e) { if (!e.status || e.status >= 500) throw e; error = e.message; }
  }
  res.render('admin/checkin', { title: 'Check-in', code: req.query.code || '', result, error, today: T.nowVN().date });
}));

router.post('/checkin/:code', wrap(async (req, res) => {
  try {
    const n = await booking.checkIn(req.params.code);
    req.flash('success', `Đã check-in ${n} giờ chơi cho mã ${req.params.code.toUpperCase()}.`);
  } catch (e) {
    if (!e.status || e.status >= 500) throw e;
    req.flash('danger', e.message);
  }
  res.redirect('/admin/checkin?code=' + encodeURIComponent(req.params.code));
}));

// ---------- Nhật ký email ----------
// ---------- Cửa hàng vợt: phiếu giữ hàng và tồn kho ----------
const shop = require('../services/shopService');
const Product = require('../models/Product');
const RES_STATUS = { reserved: 'Đang giữ', picked: 'Đã nhận', cancelled: 'Đã hủy' };

router.get('/shop', wrap(async (req, res) => {
  const status = RES_STATUS[req.query.status] ? req.query.status : 'reserved';
  const branch = mongoose.isValidObjectId(req.query.branch) ? req.query.branch : '';
  const [list, products, branches, counts] = await Promise.all([
    shop.listReservations({ status, branch }),
    Product.find().sort({ sport: 1, brand: 1, name: 1 }).lean(),
    Branch.find().sort({ name: 1 }).lean(),
    require('../models/Reservation').aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
  ]);
  const count = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  res.render('admin/shop', { title: 'Cửa hàng vợt', list, products, branches, status, branch, count, RES_STATUS });
}));

const shopAction = (fn, msg) => wrap(async (req, res) => {
  try { await fn(req); req.flash('success', msg); }
  catch (err) { if (!err.status || err.status >= 500) throw err; req.flash('danger', err.message); }
  const back = req.get('referer');
  let to = '/admin/shop';
  try { const u = new URL(back); if (u.host === req.get('host')) to = u.pathname + u.search; } catch (e) { /* bỏ qua */ }
  res.redirect(to);
});

router.post('/reservations/:id/picked', shopAction((req) => shop.markPicked(req.params.id), 'Đã ghi nhận khách nhận vợt.'));
router.post('/reservations/:id/cancel', shopAction((req) => shop.cancelReservation(req.params.id, req.session.user), 'Đã hủy phiếu và trả vợt về kho.'));
router.post('/products/:id/stock', shopAction((req) => shop.setStock(req.params.id, req.body.stock), 'Đã cập nhật tồn kho.'));

router.get('/emails', wrap(async (req, res) => {
  const list = await require('../models/EmailLog').find().sort({ createdAt: -1 }).limit(100).lean();
  const mode = process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? 'Gmail' : process.env.SMTP_HOST ? 'SMTP' : 'Hộp thư thử (Ethereal)';
  res.render('admin/emails', { title: 'Email đã gửi', list, mode });
}));

module.exports = router;
