const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Match = require('../models/Match');
const Court = require('../models/Court');
const { HttpError } = require('../utils/errors');
const T = require('../utils/time');

async function createMatch({ userId, bookingId, needed, level, note }) {
  if (!mongoose.isValidObjectId(bookingId)) throw new HttpError(404, 'Không tìm thấy lượt đặt');
  needed = Number(needed);
  if (!Number.isInteger(needed) || needed < 1 || needed > 10) throw new HttpError(400, 'Số người cần thêm phải từ 1 đến 10');

  const b = await Booking.findOne({ _id: bookingId, user: userId, status: 'confirmed' });
  if (!b) throw new HttpError(404, 'Chỉ đăng kèo cho lượt đặt đã thanh toán của bạn');
  if (T.isPast(b.date, b.startHour)) throw new HttpError(400, 'Lượt đặt này đã qua');

  const court = await Court.findById(b.court);
  try {
    return await Match.create({
      booking: b._id, host: userId, court: b.court, date: b.date, startHour: b.startHour,
      sport: court.sport, level: ['beginner', 'intermediate', 'advanced'].includes(level) ? level : 'beginner',
      needed, note: String(note || '').slice(0, 200)
    });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'Lượt đặt này đã có kèo');
    throw err;
  }
}

// Tham gia kèo an toàn khi nhiều người bấm cùng lúc:
// điều kiện "còn chỗ, chưa tham gia, chưa phải chủ kèo" nằm ngay trong câu lệnh cập nhật.
async function joinMatch(matchId, userId) {
  if (!mongoose.isValidObjectId(matchId)) throw new HttpError(404, 'Không tìm thấy kèo');
  const m = await Match.findOneAndUpdate(
    { _id: matchId, status: 'open', host: { $ne: userId }, players: { $ne: userId }, $expr: { $lt: [{ $size: '$players' }, '$needed'] } },
    { $push: { players: userId } },
    { new: true }
  );
  if (!m) throw new HttpError(409, 'Không thể tham gia: kèo đã đủ người, đã đóng, hoặc bạn đã tham gia');
  if (m.players.length >= m.needed) {
    await Match.updateOne({ _id: m._id, status: 'open' }, { $set: { status: 'full' } });
    m.status = 'full';
  }
  return m;
}

async function listOpenMatches({ sport, date, userId } = {}) {
  const today = T.nowVN().date;
  const filter = { status: { $in: ['open', 'full'] }, date: { $gte: today } };
  if (sport) filter.sport = sport;
  if (date && T.isValidDate(date)) filter.date = date;
  const list = await Match.find(filter)
    .populate('host', 'name level')
    .populate({ path: 'court', populate: { path: 'branch' } })
    .sort({ date: 1, startHour: 1 }).limit(60).lean();
  return list.filter((m) => !T.isPast(m.date, m.startHour)).map((m) => ({
    ...m,
    joined: userId ? m.players.some((p) => String(p) === String(userId)) : false,
    isHost: userId ? String(m.host._id) === String(userId) : false,
    spotsLeft: m.needed - m.players.length
  }));
}

module.exports = { createMatch, joinMatch, listOpenMatches };
