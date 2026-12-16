// Cổng vào khi chạy trên Vercel (serverless). Chạy trên máy thì vẫn dùng `npm run dev` / `npm start` như cũ.
// Vercel nhận "app" mặc định từ file này; lần đầu có request thì nối database và lắp các route một lần.
const express = require('express');
const { app, setup } = require('./src/app');
const connectDB = require('./src/config/db');
const models = require('./src/models');

let ready = null;
function init() {
  if (!ready) {
    ready = (async () => {
      await connectDB();
      await require('./src/services/maintenance').runMaintenance();
      for (const m of Object.values(models)) await m.init();   // tạo index chống trùng
      setup();
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}

const server = express();
server.set('trust proxy', 1);   // Vercel đứng trước bằng HTTPS: để cookie "secure" của phiên đăng nhập hoạt động
server.use(async (req, res, next) => {
  try { await init(); next(); } catch (err) { console.error('Cannot start:', err.message); res.status(500).send('Không kết nối được database'); }
});
server.use(app);

module.exports = server;
