// Chứng minh chống đặt trùng: 50 yêu cầu cùng đặt MỘT khung giờ cùng lúc.
// Kết quả mong đợi: đúng 1 thành công, 49 bị chặn (409).   Chạy: npm run stress
require('dotenv').config();
const mongoose = require('mongoose');
const { Court, User, Booking } = require('../src/models');
const { createBooking } = require('../src/services/bookingService');
const T = require('../src/utils/time');

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  await Booking.init();
  const court = await Court.findOne({ status: 'active' });
  const user = await User.findOne({ role: 'user' });
  if (!court || !user) throw new Error('Chưa có dữ liệu, hãy chạy: npm run seed');

  const date = T.addDays(T.nowVN().date, 20);
  const hour = court.openHour + 3;
  await Booking.deleteMany({ court: court._id, date, startHour: hour });

  console.log(`Bắn 50 yêu cầu cùng lúc vào: ${court.name}, ${date}, ${hour}h ...`);
  const results = await Promise.allSettled(Array.from({ length: 50 }, () => createBooking({ userId: user._id, courtId: String(court._id), date, hour })));
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  const conflict = results.filter((r) => r.status === 'rejected' && r.reason.status === 409).length;
  const other = 50 - ok - conflict;

  console.log(`Thành công: ${ok}\nBị chặn (409): ${conflict}\nLỗi khác: ${other}`);
  const pass = ok === 1 && conflict === 49;
  console.log(pass ? 'ĐẠT: chỉ 1 người đặt được, 49 người bị chặn.' : 'KHÔNG ĐẠT');
  await Booking.deleteMany({ court: court._id, date, startHour: hour });
  await mongoose.disconnect();
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
