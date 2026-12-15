const { HttpError } = require('../utils/errors');

// Trang web: chưa đăng nhập thì chuyển sang /login, nhớ trang đang xem để quay lại sau.
const requireLogin = (req, res, next) => {
  if (req.session.user) return next();
  res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
};

const requireAdmin = (req, res, next) => {
  if (!req.session.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  if (req.session.user.role !== 'admin') return next(new HttpError(403, 'Bạn không có quyền vào trang này'));
  next();
};

// API: trả JSON thay vì chuyển trang.
const apiAuth = (req, res, next) =>
  req.session.user ? next() : next(new HttpError(401, 'Bạn cần đăng nhập'));

const apiAdmin = (req, res, next) => {
  if (!req.session.user) return next(new HttpError(401, 'Bạn cần đăng nhập'));
  if (req.session.user.role !== 'admin') return next(new HttpError(403, 'Chỉ admin mới dùng được'));
  next();
};

// Bắt lỗi của hàm async để chuyển cho error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { requireLogin, requireAdmin, apiAuth, apiAdmin, wrap };
