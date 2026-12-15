const router = require('express').Router();
const { apiAuth, apiAdmin, wrap } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const booking = require('../services/bookingService');
const matchSvc = require('../services/matchService');
const shop = require('../services/shopService');
const stats = require('../services/statsService');
const assistant = require('../services/assistantService');
const notify = require('../services/notifyService');
const T = require('../utils/time');
const C = require('../config/constants');

const uid = (req) => req.session.user?.id;

// ----- Lịch và đặt sân -----
router.get('/courts/:id/slots', wrap(async (req, res) => {
  res.json(await booking.getSlots(req.params.id, req.query.date || T.nowVN().date, uid(req)));
}));

router.get('/availability', wrap(async (req, res) => {
  res.json(await booking.availability({ date: req.query.date || T.nowVN().date, branch: req.query.branch, sport: req.query.sport, userId: uid(req) }));
}));

router.post('/bookings', apiAuth, wrap(async (req, res) => {
  const hours = Array.isArray(req.body.hours) ? req.body.hours : [req.body.hour];
  const list = await booking.createBookings({ userId: uid(req), courtId: req.body.courtId, date: req.body.date, hours });
  res.status(201).json({ id: list[0]._id, count: list.length, expiresAt: list[0].expiresAt, checkoutUrl: `/bookings/${list[0]._id}/checkout` });
}));

router.post('/bookings/:id/pay', apiAuth, wrap(async (req, res) => {
  const b = await booking.payBooking(req.params.id, uid(req));
  notify.bookingPaid(b._id);   // gửi ngầm email xác nhận kèm mã đặt sân
  res.json({ id: b._id, status: b.status, code: b.code });
}));

router.delete('/bookings/:id', apiAuth, wrap(async (req, res) => {
  if (req.query.group === '1') {
    const n = await booking.cancelGroup(req.params.id, req.session.user);
    return res.json({ cancelled: n });
  }
  const b = await booking.cancelBooking(req.params.id, req.session.user);
  notify.bookingCancelled(b._id, String(b.user) !== String(uid(req)));
  res.json({ id: b._id, status: b.status });
}));

// ----- Kèo ghép -----
router.get('/matches', wrap(async (req, res) => {
  res.json(await matchSvc.listOpenMatches({ sport: C.SPORTS[req.query.sport] ? req.query.sport : undefined, date: req.query.date, userId: uid(req) }));
}));

router.post('/matches', apiAuth, wrap(async (req, res) => {
  const m = await matchSvc.createMatch({ userId: uid(req), ...req.body });
  res.status(201).json({ id: m._id });
}));

router.post('/matches/:id/join', apiAuth, wrap(async (req, res) => {
  const m = await matchSvc.joinMatch(req.params.id, uid(req));
  res.json({ id: m._id, status: m.status, players: m.players.length, needed: m.needed });
}));

// ----- Cửa hàng vợt -----
router.post('/rackets/recommend', wrap(async (req, res) => {
  const { sport, level, style, budget } = req.body;
  const list = await shop.recommendRackets({
    sport: ['badminton', 'pickleball'].includes(sport) ? sport : undefined,
    level: C.LEVELS[level] ? level : 'beginner',
    style: C.STYLES[style] ? style : 'all-round',
    budget: Number(budget) || 0
  });
  res.json(list.map((p) => ({ id: p._id, name: p.name, brand: p.brand, price: p.price, image: p.image, level: p.level, style: p.style, stock: p.stock, reasons: p.reasons, score: p.score })));
}));

router.post('/products/:id/reserve', apiAuth, wrap(async (req, res) => {
  const r = await shop.reserveProduct(req.params.id, uid(req), req.body.branchId);
  res.status(201).json({ id: r.reservation._id, product: r.product.name, stock: r.product.stock });
}));

// ----- Buổi học với HLV (nút "Đặt buổi học" trong ô chat) -----
router.post('/lessons', apiAuth, wrap(async (req, res) => {
  const { coachId, date, hour, sport, note } = req.body;
  const s = await require('../services/coachService').requestSession({ coachId, studentId: uid(req), date, hour, sport, note });
  res.status(201).json({ id: s._id, status: s.status });
}));

// ----- Trợ lý AI -----
router.post('/assistant/chat', wrap(async (req, res) => {
  res.json(await assistant.chat({ message: req.body.message, history: req.body.history, user: req.session.user }));
}));

// ----- Dashboard (admin) -----
router.get('/admin/stats', apiAdmin, wrap(async (req, res) => {
  res.json(await stats.getStats(req.query.days));
}));

router.use((req, res, next) => next(new HttpError(404, 'API không tồn tại')));

module.exports = router;
