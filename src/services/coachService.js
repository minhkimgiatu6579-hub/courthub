const mongoose = require('mongoose');
const Coach = require('../models/Coach');
const CoachSession = require('../models/CoachSession');
const Branch = require('../models/Branch');
const { HttpError } = require('../utils/errors');
const C = require('../config/constants');
const T = require('../utils/time');

const LESSON_HOURS = Array.from({ length: 16 }, (_, i) => 6 + i);   // 6h..21h

async function listCoaches({ sport, branch } = {}) {
  const q = { status: 'approved' };
  if (C.SPORTS[sport]) q.sports = sport;
  if (branch && mongoose.isValidObjectId(branch)) q.branch = branch;
  return Coach.find(q).populate('branch').sort({ experienceYears: -1 }).lean();
}

async function getCoach(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Không tìm thấy huấn luyện viên');
  const c = await Coach.findOne({ _id: id, status: 'approved' }).populate('branch').lean();
  if (!c) throw new HttpError(404, 'Không tìm thấy huấn luyện viên');
  return c;
}

// Lịch một ngày của HLV: giờ nào trống, giờ nào đã có học viên
async function coachDay(coachId, date) {
  const taken = await CoachSession.find({ coach: coachId, date, isActive: true }).select('startHour').lean();
  const set = new Set(taken.map((s) => s.startHour));
  return LESSON_HOURS.map((h) => ({ hour: h, state: T.isPast(date, h) ? 'past' : set.has(h) ? 'booked' : 'free' }));
}

// Đăng ký làm HLV (mỗi tài khoản một hồ sơ). Gửi lại khi bị từ chối thì chuyển về chờ duyệt.
async function applyCoach(userId, body) {
  const sports = [].concat(body.sports || []).filter((s) => C.SPORTS[s]);
  const levels = [].concat(body.levels || []).filter((l) => C.LEVELS[l]);
  const data = {
    name: String(body.name || '').trim(), phone: String(body.phone || '').trim(), sports, levels,
    branch: body.branch, pricePerHour: Number(body.pricePerHour), experienceYears: Number(body.experienceYears) || 0,
    bio: String(body.bio || '').trim().slice(0, 500), certificates: String(body.certificates || '').trim().slice(0, 200)
  };
  if (data.name.length < 2) throw new HttpError(400, 'Vui lòng nhập họ tên');
  if (!/^0\d{9}$/.test(data.phone)) throw new HttpError(400, 'Số điện thoại cần 10 chữ số, bắt đầu bằng 0');
  if (!sports.length) throw new HttpError(400, 'Chọn ít nhất một môn dạy');
  if (!levels.length) throw new HttpError(400, 'Chọn ít nhất một trình độ học viên');
  if (!mongoose.isValidObjectId(data.branch) || !(await Branch.exists({ _id: data.branch }))) throw new HttpError(400, 'Chọn chi nhánh dạy');
  if (!(data.pricePerHour >= 50000 && data.pricePerHour <= 2000000)) throw new HttpError(400, 'Học phí mỗi giờ từ 50.000đ đến 2.000.000đ');

  const existing = await Coach.findOne({ user: userId });
  if (existing && existing.status !== 'rejected') throw new HttpError(409, existing.status === 'approved' ? 'Bạn đã là huấn luyện viên' : 'Hồ sơ của bạn đang chờ duyệt');
  if (existing) { Object.assign(existing, data, { status: 'pending' }); return existing.save(); }
  return Coach.create({ ...data, user: userId });
}

// Học viên gửi yêu cầu buổi học. Index unique trên (coach, date, startHour) chống hai người đặt trùng giờ.
async function requestSession({ coachId, studentId, date, hour, sport, note }) {
  const coach = await getCoach(coachId);
  if (String(coach.user) === String(studentId)) throw new HttpError(400, 'Bạn không thể tự đặt lịch với chính mình');
  const h = Number(hour);
  if (!T.isValidDate(date) || !LESSON_HOURS.includes(h)) throw new HttpError(400, 'Ngày hoặc giờ không hợp lệ');
  if (T.isPast(date, h)) throw new HttpError(400, 'Giờ này đã qua');
  if (date > T.addDays(T.nowVN().date, C.MAX_DAYS_AHEAD)) throw new HttpError(400, `Chỉ đặt trước tối đa ${C.MAX_DAYS_AHEAD} ngày`);
  const s = coach.sports.includes(sport) ? sport : coach.sports[0];
  try {
    return await CoachSession.create({ coach: coach._id, student: studentId, sport: s, date, startHour: h, price: coach.pricePerHour, note: String(note || '').slice(0, 200) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'Giờ này HLV vừa có người đặt, vui lòng chọn giờ khác');
    throw err;
  }
}

// HLV nhận/từ chối: chỉ đổi được khi yêu cầu còn ở trạng thái "requested" (nguyên tử)
async function respond(sessionId, coachUserId, accept) {
  const coach = await Coach.findOne({ user: coachUserId, status: 'approved' });
  if (!coach) throw new HttpError(403, 'Bạn không phải huấn luyện viên');
  const set = accept ? { status: 'accepted', isActive: true } : { status: 'declined', isActive: false };
  const s = await CoachSession.findOneAndUpdate({ _id: sessionId, coach: coach._id, status: 'requested' }, { $set: set }, { new: true });
  if (!s) throw new HttpError(409, 'Yêu cầu không còn chờ xử lý');
  return s;
}

async function cancelSession(sessionId, studentId) {
  const s = await CoachSession.findOne({ _id: sessionId, student: studentId, isActive: true });
  if (!s) throw new HttpError(404, 'Không tìm thấy buổi học');
  const hoursLeft = (T.slotStart(s.date, s.startHour) - Date.now()) / 3600000;
  if (s.status === 'accepted' && hoursLeft < C.CANCEL_BEFORE_HOURS) throw new HttpError(400, `Chỉ hủy được trước giờ học ${C.CANCEL_BEFORE_HOURS} tiếng`);
  s.status = 'cancelled';
  return s.save();
}

const mySessions = (studentId) =>
  CoachSession.find({ student: studentId }).populate({ path: 'coach', populate: { path: 'branch' } }).sort({ date: -1, startHour: -1 }).limit(30).lean();

async function coachInbox(coachUserId) {
  const coach = await Coach.findOne({ user: coachUserId }).populate('branch').lean();
  if (!coach) return { coach: null, sessions: [] };
  const sessions = await CoachSession.find({ coach: coach._id, date: { $gte: T.addDays(T.nowVN().date, -7) } })
    .populate('student', 'name email phone').sort({ date: 1, startHour: 1 }).lean();
  return { coach, sessions };
}

module.exports = { LESSON_HOURS, listCoaches, getCoach, coachDay, applyCoach, requestSession, respond, cancelSession, mySessions, coachInbox };
