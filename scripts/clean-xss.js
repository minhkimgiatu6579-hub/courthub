// Dọn dữ liệu độc bằng tay (server cũng tự chạy việc này mỗi lần khởi động).   Chạy: node scripts/clean-xss.js
require('dotenv').config();
const mongoose = require('mongoose');
const { cleanXss, syncAdminPassword } = require('../src/services/maintenance');
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await cleanXss(); await syncAdminPassword();
  console.log('Xong.');
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
