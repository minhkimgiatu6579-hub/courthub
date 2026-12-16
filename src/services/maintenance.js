// Việc bảo trì chạy mỗi lần server khởi động (an toàn khi chạy lại nhiều lần):
// 1. Dọn dữ liệu độc (thẻ HTML/script) đã lỡ lưu trước khi vá XSS.
// 2. Đồng bộ mật khẩu tài khoản admin với ADMIN_PASSWORD trong .env; khi đổi, đăng xuất mọi phiên admin cũ.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const BAD = /[<>]|javascript:|onerror|<\/?script/i;
const strip = (v) => (typeof v === 'string' ? v.replace(/[<>]/g, '') : Array.isArray(v) ? v.map(strip) : v);
const TEXT_FIELDS = {
  users: ['name', 'phone'], branches: ['name', 'address'], courts: ['name'],
  tournaments: ['name', 'description', 'prize'], teamregistrations: ['teamName', 'members', 'phone', 'note'],
  coaches: ['name', 'bio', 'headline', 'phone'], coachsessions: ['note'], matches: ['note'], products: ['name', 'description']
};

async function cleanXss(log = console.log) {
  const db = mongoose.connection.db;
  const courts = await db.collection('courts').find({}, { projection: { name: 1 } }).toArray();
  const badIds = courts.filter((c) => BAD.test(c.name || '')).map((c) => c._id);
  if (badIds.length) {
    const bookingIds = (await db.collection('bookings').find({ court: { $in: badIds } }, { projection: { _id: 1 } }).toArray()).map((b) => b._id);
    const m = bookingIds.length ? (await db.collection('matches').deleteMany({ booking: { $in: bookingIds } })).deletedCount : 0;
    const b = bookingIds.length ? (await db.collection('bookings').deleteMany({ _id: { $in: bookingIds } })).deletedCount : 0;
    const c = (await db.collection('courts').deleteMany({ _id: { $in: badIds } })).deletedCount;
    log(`[bảo trì] Đã xóa ${c} sân có tên độc (kèm ${b} lượt đặt, ${m} kèo)`);
  }
  for (const [col, keys] of Object.entries(TEXT_FIELDS)) {
    const docs = await db.collection(col).find({ $or: keys.map((k) => ({ [k]: { $regex: '[<>]' } })) }).toArray();
    for (const d of docs) {
      const set = {};
      for (const k of keys) if (d[k] != null) set[k] = strip(d[k]);
      await db.collection(col).updateOne({ _id: d._id }, { $set: set });
    }
    if (docs.length) log(`[bảo trì] ${col}: đã làm sạch ${docs.length} bản ghi`);
  }
}

async function syncAdminPassword(log = console.log) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 6) return;
  const db = mongoose.connection.db;
  const admin = await db.collection('users').findOne({ email: 'admin@courthub.vn' });
  if (!admin || (admin.passwordHash && (await bcrypt.compare(pw, admin.passwordHash)))) return;   // đã khớp: không làm gì
  await db.collection('users').updateOne({ _id: admin._id }, { $set: { passwordHash: await bcrypt.hash(pw, 10), role: 'admin' } });
  const killed = (await db.collection('sessions').deleteMany({ session: { $regex: String(admin._id) } })).deletedCount;
  log(`[bảo trì] Đã đổi mật khẩu admin theo ADMIN_PASSWORD và đăng xuất ${killed} phiên admin cũ`);
}

async function runMaintenance() {
  try { await cleanXss(); } catch (e) { console.error('[bảo trì] dọn dữ liệu lỗi:', e.message); }
  try { await syncAdminPassword(); } catch (e) { console.error('[bảo trì] đổi mật khẩu admin lỗi:', e.message); }
}

module.exports = { runMaintenance, cleanXss, syncAdminPassword };
