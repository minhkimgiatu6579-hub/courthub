const mongoose = require('mongoose');
const crypto = require('crypto');
const Court = require('../models/Court');
const Booking = require('../models/Booking');
const Match = require('../models/Match');
const { HttpError } = require('../utils/errors');
const T = require('../utils/time');
const C = require('../config/constants');
const { priceFor } = require('./pricing');
const weather = require('./weatherService');

const isId = (id) => mongoose.isValidObjectId(id);

// Nhả các lượt giữ chỗ đã quá hạn. Gọi trước mỗi lần đọc/ghi lịch và định kỳ mỗi phút.
async function expireHolds() {
  await Booking.updateMany(
    { status: 'pending', expiresAt: { $lt: new Date() } },
    { $set: { status: 'expired', isActive: false } }
  );
}

function slotState(b, userId, date, hour) {
  if (T.isPast(date, hour)) return 'past';
  if (!b) return 'free';
  if (userId && String(b.user) === String(userId)) return 'mine';
  return b.status === 'pending' ? 'hold' : 'booked';
}

// Lưới giờ của một sân trong một ngày.
async function getSlots(courtId, date, userId) {
  if (!isId(courtId)) throw new HttpError(404, 'Không tìm thấy sân');
  if (!T.isValidDate(date)) throw new HttpError(400, 'Ngày không hợp lệ');
  const court = await Court.findById(courtId).populate('branch');
  if (!court || court.status !== 'active') throw new HttpError(404, 'Không tìm thấy sân');

  await expireHolds();
  const bookings = await Booking.find({ court: court._id, date, isActive: true }).lean();
  const byHour = new Map(bookings.map((b) => [b.startHour, b]));
  const w = await weather.getDayForecast(court.branch, date);

  const slots = [];
  for (let h = court.openHour; h < court.closeHour; h++) {
    slots.push({
      hour: h,
      state: slotState(byHour.get(h), userId, date, h),
      price: priceFor(court, date, h),
      rain: court.indoor || !w ? null : w.hourly[h].rain   // sân trong nhà không lo mưa
    });
  }
  return {
    court: { id: court._id, name: court.name, sport: court.sport, indoor: court.indoor, branch: court.branch.name, openHour: court.openHour, closeHour: court.closeHour },
    date,
    slots,
    weather: w ? { maxRain: w.maxRain, tempMax: w.tempMax } : null
  };
}

// Đặt sân = giữ chỗ 5 phút (pending). Chống trùng do index của MongoDB đảm nhiệm.
async function createBooking({ userId, courtId, date, hour }) {
  hour = Number(hour);
  if (!isId(courtId)) throw new HttpError(404, 'Không tìm thấy sân');
  if (!T.isValidDate(date) || !Number.isInteger(hour)) throw new HttpError(400, 'Dữ liệu đặt sân không hợp lệ');

  const court = await Court.findById(courtId);
  if (!court || court.status !== 'active') throw new HttpError(404, 'Không tìm thấy sân');
  if (hour < court.openHour || hour >= court.closeHour) throw new HttpError(400, 'Giờ này nằm ngoài giờ mở cửa của sân');
  if (T.isPast(date, hour)) throw new HttpError(400, 'Không thể đặt giờ đã qua');
  if (date > T.addDays(T.nowVN().date, C.MAX_DAYS_AHEAD)) throw new HttpError(400, `Chỉ đặt trước tối đa ${C.MAX_DAYS_AHEAD} ngày`);

  await expireHolds();
  try {
    return await Booking.create({
      court: court._id, user: userId, date, startHour: hour,
      price: priceFor(court, date, hour), status: 'pending',
      expiresAt: new Date(Date.now() + C.HOLD_MINUTES * 60 * 1000)
    });
  } catch (err) {
    // E11000 = vi phạm unique index = có người đặt trước một tích tắc
    if (err.code === 11000) throw new HttpError(409, 'Giờ này vừa có người đặt. Vui lòng chọn giờ khác.', 'SLOT_TAKEN');
    throw err;
  }
}

// Đặt nhiều giờ liền nhau (tối đa 4) trong một lần. Nếu một giờ bị trùng thì hoàn tác các giờ đã giữ.
async function createBookings({ userId, courtId, date, hours }) {
  const list = [...new Set((Array.isArray(hours) ? hours : []).map(Number))].sort((a, b) => a - b);
  if (!list.length || list.length > 4 || list.some((h) => !Number.isInteger(h))) throw new HttpError(400, 'Chỉ đặt tối đa 4 giờ liền nhau trong một lần');
  if (list.some((h, i) => i > 0 && h !== list[i - 1] + 1)) throw new HttpError(400, 'Các giờ phải liền nhau');
  const group = crypto.randomUUID();
  const created = [];
  try {
    for (const hour of list) {
      const b = await createBooking({ userId, courtId, date, hour });
      b.group = group;
      await Booking.updateOne({ _id: b._id }, { $set: { group } });
      created.push(b);
    }
  } catch (err) {
    if (created.length) await Booking.updateMany({ _id: { $in: created.map((b) => b._id) } }, { $set: { status: 'cancelled', isActive: false } });
    throw err;
  }
  return created;
}

// Các lượt đặt cùng nhóm với một lượt (để thanh toán/hủy một lần)
async function groupOf(bookingId, userId) {
  const b = await Booking.findOne({ _id: bookingId, user: userId });
  if (!b) return [];
  return b.group ? Booking.find({ group: b.group, user: userId }).sort({ startHour: 1 }) : [b];
}

// Thanh toán giả lập: pending -> confirmed, chỉ khi còn hạn giữ chỗ.
async function payBooking(bookingId, userId) {
  if (!isId(bookingId)) throw new HttpError(404, 'Không tìm thấy lượt đặt');
  const items = (await groupOf(bookingId, userId)).filter((x) => x.status === 'pending');
  const expired = new HttpError(410, 'Lượt giữ chỗ đã hết hạn hoặc không tồn tại. Vui lòng đặt lại.');
  if (!items.length) throw expired;
  // Chỉ thanh toán khi TẤT CẢ các giờ trong nhóm còn hạn giữ chỗ
  const res = await Booking.updateMany(
    { _id: { $in: items.map((x) => x._id) }, user: userId, status: 'pending', expiresAt: { $gt: new Date() } },
    { $set: { status: 'confirmed', isActive: true, paidAt: new Date() }, $unset: { expiresAt: 1 } }
  );
  if (res.modifiedCount !== items.length) throw expired;
  // Cấp mã đặt sân cho cả nhóm giờ (dùng để check-in tại quầy)
  const code = items.find((x) => x.code)?.code || await newCode();
  await Booking.updateMany({ _id: { $in: items.map((x) => x._id) } }, { $set: { code } });
  return Booking.findById(items[0]._id);
}

// Mã 8 ký tự dễ đọc (bỏ 0/O, 1/I/L để khỏi nhầm), ví dụ CH7K2M9Q
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
async function newCode() {
  for (let i = 0; i < 10; i++) {
    let c = 'CH';
    for (let k = 0; k < 6; k++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!(await Booking.exists({ code: c }))) return c;
  }
  throw new HttpError(500, 'Không tạo được mã đặt sân');
}

// Tra cứu theo mã (admin, quầy lễ tân)
async function findByCode(code) {
  const c = String(code || '').trim().toUpperCase().replace(/^COURTHUB:/, '');
  if (!/^CH[A-Z0-9]{6}$/.test(c)) throw new HttpError(400, 'Mã đặt sân gồm 8 ký tự, bắt đầu bằng CH');
  const list = await Booking.find({ code: c }).populate('user', 'name email phone').populate({ path: 'court', populate: { path: 'branch' } }).sort({ startHour: 1 }).lean();
  if (!list.length) throw new HttpError(404, 'Không tìm thấy mã đặt sân này');
  return { code: c, list };
}

// Check-in: chỉ lượt đã thanh toán, chưa hủy, chưa check-in (cập nhật nguyên tử)
async function checkIn(code) {
  const { code: c } = await findByCode(code);
  const res = await Booking.updateMany({ code: c, status: 'confirmed', checkedInAt: { $exists: false } }, { $set: { checkedInAt: new Date() } });
  if (!res.modifiedCount) throw new HttpError(409, 'Mã này đã check-in hoặc không còn hiệu lực');
  return res.modifiedCount;
}

async function cancelBooking(bookingId, actor) {
  if (!isId(bookingId)) throw new HttpError(404, 'Không tìm thấy lượt đặt');
  const b = await Booking.findById(bookingId);
  if (!b || !b.isActive) throw new HttpError(404, 'Không tìm thấy lượt đặt đang hoạt động');

  const isOwner = String(b.user) === String(actor.id);
  if (!isOwner && actor.role !== 'admin') throw new HttpError(403, 'Bạn chỉ được hủy lịch của chính mình');

  if (b.status === 'confirmed' && actor.role !== 'admin') {
    const hoursLeft = (T.slotStart(b.date, b.startHour).getTime() - Date.now()) / 3600000;
    if (hoursLeft < C.CANCEL_BEFORE_HOURS) throw new HttpError(400, `Chỉ hủy được trước giờ chơi ${C.CANCEL_BEFORE_HOURS} tiếng`);
  }
  const upd = await Booking.findOneAndUpdate({ _id: b._id, isActive: true }, { $set: { status: 'cancelled', isActive: false } }, { new: true });
  if (!upd) throw new HttpError(409, 'Lượt đặt vừa được thay đổi, vui lòng tải lại');
  await Match.updateOne({ booking: b._id }, { $set: { status: 'closed' } });   // đóng kèo gắn với lượt đặt này
  return upd;
}

// Hủy cả nhóm giờ đang giữ chỗ (nút "Hủy giữ chỗ" ở trang thanh toán)
async function cancelGroup(bookingId, actor) {
  const items = (await groupOf(bookingId, actor.id)).filter((x) => x.status === 'pending');
  for (const it of items) await cancelBooking(String(it._id), actor);
  return items.length;
}

async function listMyBookings(userId) {
  await expireHolds();
  const list = await Booking.find({ user: userId, status: { $in: ['pending', 'confirmed', 'cancelled'] } })
    .populate({ path: 'court', populate: { path: 'branch' } })
    .sort({ date: -1, startHour: -1 }).limit(100).lean();
  return list.map((b) => {
    const hoursLeft = (T.slotStart(b.date, b.startHour).getTime() - Date.now()) / 3600000;
    return { ...b, canCancel: b.status === 'pending' || (b.status === 'confirmed' && hoursLeft >= C.CANCEL_BEFORE_HOURS) };
  });
}

// Bảng tổng quan: hàng là sân, cột là giờ.
async function availability({ date, branch, sport, userId }) {
  if (!T.isValidDate(date)) throw new HttpError(400, 'Ngày không hợp lệ');
  const filter = { status: 'active' };
  if (branch && isId(branch)) filter.branch = branch;
  if (sport && C.SPORTS[sport]) filter.sport = sport;

  const courts = await Court.find(filter).populate('branch').lean();
  courts.sort((a, b) => a.sport.localeCompare(b.sport) || a.branch.name.localeCompare(b.branch.name) || a.name.localeCompare(b.name, 'vi', { numeric: true }));
  if (!courts.length) return { date, hours: [], rows: [] };

  await expireHolds();
  const bookings = await Booking.find({ date, isActive: true, court: { $in: courts.map((c) => c._id) } }).lean();
  const taken = new Map(bookings.map((b) => [`${b.court}_${b.startHour}`, b]));

  const minOpen = Math.min(...courts.map((c) => c.openHour));
  const maxClose = Math.max(...courts.map((c) => c.closeHour));
  const hours = [];
  for (let h = minOpen; h < maxClose; h++) hours.push(h);

  const rows = courts.map((c) => ({
    id: c._id, name: c.name, sport: c.sport, indoor: c.indoor, branch: c.branch.name,
    cells: hours.map((h) => {
      if (h < c.openHour || h >= c.closeHour) return { hour: h, state: 'closed' };
      return { hour: h, state: slotState(taken.get(`${c._id}_${h}`), userId, date, h), price: priceFor(c, date, h) };
    })
  }));
  return { date, hours, rows };
}

module.exports = { findByCode, checkIn, expireHolds, getSlots, createBooking, createBookings, groupOf, cancelGroup, payBooking, cancelBooking, listMyBookings, availability };
