require('dotenv').config();
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const helmet = require('helmet');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const connectDB = require('./config/db');
const models = require('./models');
const C = require('./config/constants');
const T = require('./utils/time');
const { expireHolds } = require('./services/bookingService');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.SESSION_SECRET) throw new Error('Thiếu SESSION_SECRET khi chạy thật (production)');
app.set('trust proxy', 1);             // Render đứng sau proxy
app.disable('x-powered-by');
// Header bảo mật. CSP chỉ cho chạy script từ chính web (không script nội tuyến, không onerror=..., không eval),
// nên kể cả khi có chữ độc lọt vào trang, trình duyệt cũng không chạy nó.
app.use(helmet({
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'https://images.unsplash.com', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"]
    }
  }
}));
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Lớp phòng thủ thứ hai: bỏ ký tự < > khỏi mọi chữ người dùng gửi lên (trừ mật khẩu),
// để không ai lưu được thẻ HTML vào tên sân, tên đội, ghi chú...
function stripTags(v, key) {
  if (typeof v === 'string') return /password/i.test(key || '') ? v : v.replace(/[<>]/g, '');
  if (Array.isArray(v)) return v.map((x) => stripTags(x, key));
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = stripTags(v[k], k); return v; }
  return v;
}
app.use((req, res, next) => { if (req.body && typeof req.body === 'object') stripTags(req.body); next(); });
// File tĩnh nằm ở thư mục public/ ngoài cùng (Vercel phục vụ thư mục này qua CDN; chạy trên máy thì Express phục vụ).
app.use(express.static(path.join(__dirname, '..', 'public')));

// Chặn yêu cầu ghi (POST/DELETE...) đến từ trang web khác: Origin phải trùng host của web.
function sameOriginOnly(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Origin có thể là "null" ở một số trình duyệt; khi đó xét Referer. Thiếu cả hai thì cho qua (cookie sameSite=lax đã chặn gửi chéo trang).
  const source = req.get('origin') && req.get('origin') !== 'null' ? req.get('origin') : req.get('referer');
  if (source) {
    let host = null;
    try { host = new URL(source).host; } catch (e) { /* để host = null */ }
    if (host !== req.get('host')) {
      if (req.originalUrl.startsWith('/api')) return res.status(403).json({ error: 'Yêu cầu bị từ chối (khác nguồn)' });
      return res.status(403).render('error', { title: 'Bị từ chối', status: 403, message: 'Yêu cầu đến từ trang khác nên bị từ chối.' });
    }
  }
  next();
}

function setup() {
  app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-secret-doi-di',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ client: mongoose.connection.getClient(), collectionName: 'sessions' }),
    cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 7 * 24 * 3600 * 1000 }
  }));

  // Biến dùng chung cho mọi trang Pug
  app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    // Thông báo một lần (hiện ở đầu trang sau khi gửi form)
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    req.flash = (type, msg) => { req.session.flash = { type, msg }; };
    res.locals.path = req.path;
    res.locals.C = C;
    res.locals.money = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
    res.locals.fmtDate = T.formatDate;
    res.locals.WEEKDAYS = T.WEEKDAYS;
    res.locals.pad = T.pad;
    // Ảnh thật (public/images/photos/<môn>.jpg) phủ lên hình dự phòng
    const P = require('./config/photos');
    res.locals.photo = (c) => (c.name ? P.court(c) : P.category(c.sport));
    res.locals.tourPhoto = P.tournament;
    res.locals.productPhoto = P.product;
    res.locals.heroPhoto = P.hero;
    res.locals.galleryPhotos = P.gallery;
    next();
  });

  // Chi nhánh cho chân trang (lưu tạm 60 giây để không truy vấn mỗi lần)
  let branchCache = { at: 0, list: [] };
  app.use(async (req, res, next) => {
    if (Date.now() - branchCache.at > 60000) {
      try { branchCache = { at: Date.now(), list: await models.Branch.find().sort({ name: 1 }).lean() }; } catch (e) { /* giữ bản cũ */ }
    }
    res.locals.footerBranches = branchCache.list;
    next();
  });

  // Người dùng có hồ sơ HLV không (để hiện mục "Lịch dạy")
  app.use(async (req, res, next) => {
    res.locals.coachStatus = null;
    if (req.session.user) {
      try {
        const c = await models.Coach.findOne({ user: req.session.user.id }).select('status').lean();
        res.locals.coachStatus = c ? c.status : null;
      } catch (e) { /* bỏ qua */ }
    }
    next();
  });

  app.use(sameOriginOnly);
  app.use(require('./routes/auth'));
  app.use('/api', require('./routes/api'));
  app.use('/admin', require('./routes/admin'));
  app.use(require('./routes/community'));
  app.use(require('./routes/pages'));

  app.use((req, res, next) => {
    const err = new Error('Không tìm thấy trang này');
    err.status = 404;
    next(err);
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.name === 'CastError' || err.name === 'ValidationError' ? 400 : 500);
    if (status >= 500) console.error(err);
    const message = status >= 500 ? 'Có lỗi xảy ra, vui lòng thử lại' : err.message;
    if (req.originalUrl.startsWith('/api')) return res.status(status).json({ error: message, code: err.code });
    res.status(status).render('error', { title: 'Có lỗi', status, message });
  });
}

async function start() {
  await connectDB();
  await require('./services/maintenance').runMaintenance();
  for (const m of Object.values(models)) await m.init();   // đảm bảo index (kể cả chống trùng) đã được tạo
  setup();
  setInterval(() => expireHolds().catch(() => {}), 60 * 1000);
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Running on http://localhost:${port}`));
}

if (require.main === module) {
  start().catch((err) => { console.error('Cannot start:', err.message); process.exit(1); });
}

module.exports = { app, setup };
