// Giải đấu và huấn luyện viên (trang render ở server, form gửi bằng POST).
const router = require('express').Router();
const Branch = require('../models/Branch');
const { requireLogin, wrap } = require('../middleware/auth');
const tour = require('../services/tournamentService');
const coachSvc = require('../services/coachService');
const C = require('../config/constants');
const notify = require('../services/notifyService');
const T = require('../utils/time');

// Chạy một thao tác form: lỗi nghiệp vụ thì báo lên đầu trang rồi quay lại
const action = (fn, back) => wrap(async (req, res) => {
  try {
    const msg = await fn(req, res);
    if (res.headersSent) return;
    if (msg) req.flash('success', msg);
  } catch (err) {
    if (!err.status || err.status >= 500) throw err;
    req.flash('danger', err.message);
  }
  res.redirect(typeof back === 'function' ? back(req) : back);
});

const backTo = (req, fallback) => {
  const r = req.get('referer');
  try { const u = new URL(r); if (u.host === req.get('host')) return u.pathname + u.search; } catch (e) { /* bỏ qua */ }
  return fallback;
};

// ---------- Giải đấu ----------
router.get('/tournaments', wrap(async (req, res) => {
  const sport = C.SPORTS[req.query.sport] ? req.query.sport : '';
  const all = await tour.listTournaments(sport ? { sport } : {});
  res.render('tournaments/list', {
    title: 'Giải đấu', sport,
    ongoing: all.filter((t) => t.state.key === 'ongoing'),
    upcoming: all.filter((t) => ['open', 'full', 'closed'].includes(t.state.key)),
    finished: all.filter((t) => t.state.key === 'finished').reverse()
  });
}));

router.get('/tournaments/:slug', wrap(async (req, res) => {
  const t = await tour.getBySlug(req.params.slug);
  const teams = await tour.teamsOf(t._id);
  const uid = req.session.user?.id;
  const mine = uid ? teams.find((x) => String(x.user) === uid) : null;
  res.render('tournaments/detail', { title: t.name, t, teams, mine, levels: C.LEVELS });
}));

router.post('/tournaments/:slug/register', requireLogin, action(async (req) => {
  const reg = await tour.registerTeam({ slug: req.params.slug, userId: req.session.user.id, ...req.body });
  notify.teamRegistered(reg);
  return 'Đăng ký đội thành công! Hẹn gặp bạn ở giải.';
}, (req) => `/tournaments/${encodeURIComponent(req.params.slug)}`));

router.post('/reservations/:id/cancel', requireLogin, action(async (req) => {
  await require('../services/shopService').cancelReservation(req.params.id, req.session.user);
  return 'Đã hủy giữ vợt.';
}, '/bookings/mine#vot'));

router.post('/registrations/:id/cancel', requireLogin, action(async (req) => {
  await tour.cancelRegistration(req.params.id, req.session.user.id);
  return 'Đã hủy đăng ký đội.';
}, (req) => backTo(req, '/bookings/mine')));

// ---------- Huấn luyện viên ----------
router.get('/coaches', wrap(async (req, res) => {
  const sport = C.SPORTS[req.query.sport] ? req.query.sport : '';
  const branch = req.query.branch || '';
  const [coaches, branches] = await Promise.all([coachSvc.listCoaches({ sport, branch }), Branch.find().sort({ name: 1 }).lean()]);
  res.render('coaches/list', { title: 'Huấn luyện viên', coaches, branches, q: { sport, branch }, levels: C.LEVELS });
}));

router.get('/coaches/apply', requireLogin, wrap(async (req, res) => {
  const Coach = require('../models/Coach');
  const existing = await Coach.findOne({ user: req.session.user.id }).lean();
  res.render('coaches/apply', { title: 'Đăng ký làm HLV', existing, form: existing || { name: req.session.user.name, sports: [], levels: [] }, branches: await Branch.find().sort({ name: 1 }).lean(), levels: C.LEVELS });
}));

router.post('/coaches/apply', requireLogin, action(async (req) => {
  await coachSvc.applyCoach(req.session.user.id, req.body);
  return 'Đã gửi hồ sơ. CourtHub sẽ duyệt trong 24 giờ.';
}, '/coaches/apply'));

router.get('/coaches/:id', wrap(async (req, res) => {
  const coach = await coachSvc.getCoach(req.params.id);
  const today = T.nowVN().date;
  const date = T.isValidDate(req.query.date) && req.query.date >= today && req.query.date <= T.addDays(today, C.MAX_DAYS_AHEAD)
    ? req.query.date : (T.nowVN().hour >= 21 ? T.addDays(today, 1) : today);
  const days = Array.from({ length: 10 }, (_, i) => {
    const d = T.addDays(today, i);
    return { date: d, label: i === 0 ? 'Hôm nay' : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][T.dayOfWeek(d)], day: d.slice(8) + '/' + d.slice(5, 7) };
  });
  res.render('coaches/detail', { title: coach.name, coach, date, days, slots: await coachSvc.coachDay(coach._id, date), levels: C.LEVELS });
}));

router.post('/coaches/:id/request', requireLogin, action(async (req) => {
  await coachSvc.requestSession({ coachId: req.params.id, studentId: req.session.user.id, ...req.body });
  return 'Đã gửi yêu cầu. HLV sẽ xác nhận sớm, bạn theo dõi ở "Lịch của tôi".';
}, (req) => `/coaches/${req.params.id}?date=${encodeURIComponent(req.body.date || '')}`));

router.post('/lessons/:id/cancel', requireLogin, action(async (req) => {
  await coachSvc.cancelSession(req.params.id, req.session.user.id);
  return 'Đã hủy buổi học.';
}, '/bookings/mine'));

// Hộp yêu cầu của HLV
router.get('/coach/inbox', requireLogin, wrap(async (req, res) => {
  const { coach, sessions } = await coachSvc.coachInbox(req.session.user.id);
  if (!coach) return res.redirect('/coaches/apply');
  res.render('coaches/inbox', { title: 'Lịch dạy', coach, sessions, nowDate: T.nowVN().date });
}));

// Express 5 không hỗ trợ regex trong đường dẫn nên kiểm tra act bằng tay
router.post('/coach/sessions/:id/:act', requireLogin, action(async (req) => {
  const accept = req.params.act === 'accept';
  if (!accept && req.params.act !== 'decline') return null;
  const s = await coachSvc.respond(req.params.id, req.session.user.id, accept);
  notify.lessonResponded(s);
  return accept ? 'Đã nhận buổi học.' : 'Đã từ chối yêu cầu.';
}, '/coach/inbox'));

module.exports = router;
