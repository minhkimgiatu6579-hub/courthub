const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { wrap } = require('../middleware/auth');

// Giới hạn đăng nhập/đăng ký sai liên tục: tối đa 15 lần mỗi 15 phút cho mỗi địa chỉ IP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).render('error', { title: 'Quá nhiều lần thử', status: 429, message: 'Bạn thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.' })
});

// Chỉ cho phép quay lại đường dẫn nội bộ, tránh bị lợi dụng chuyển hướng ra trang lạ.
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : '/');

function login(req, user, next) {
  const data = { id: String(user._id), name: user.name, role: user.role };
  req.session.regenerate((err) => {     // cấp phiên mới sau khi đăng nhập để chống session fixation
    if (err) return next(err);
    req.session.user = data;
    req.session.save(next);
  });
}

router.get('/login', (req, res) => res.render('login', { title: 'Đăng nhập', next: safeNext(req.query.next), error: null, email: '' }));

router.post('/login', authLimiter, wrap(async (req, res, next) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const user = await User.findOne({ email });
  const ok = user && (await bcrypt.compare(String(req.body.password || ''), user.passwordHash));
  if (!ok) return res.status(401).render('login', { title: 'Đăng nhập', next: safeNext(req.body.next), error: 'Email hoặc mật khẩu không đúng', email });
  login(req, user, (err) => (err ? next(err) : res.redirect(safeNext(req.body.next))));
}));

router.get('/register', (req, res) => res.render('register', { title: 'Đăng ký', error: null, form: {} }));

router.post('/register', authLimiter, wrap(async (req, res, next) => {
  const form = { name: String(req.body.name || '').trim(), email: String(req.body.email || '').toLowerCase().trim(), phone: String(req.body.phone || '').trim() };
  const password = String(req.body.password || '');
  const fail = (error) => res.status(400).render('register', { title: 'Đăng ký', error, form });
  if (form.name.length < 2) return fail('Vui lòng nhập họ tên');
  if (!/^\S+@\S+\.\S+$/.test(form.email)) return fail('Email không hợp lệ');
  if (password.length < 6) return fail('Mật khẩu cần ít nhất 6 ký tự');
  if (await User.exists({ email: form.email })) return fail('Email này đã được đăng ký');
  const user = await User.create({ ...form, passwordHash: await bcrypt.hash(password, 10) });
  login(req, user, (err) => (err ? next(err) : res.redirect('/courts')));
}));

router.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

module.exports = router;
