const mongoose = require('mongoose');
const Tournament = require('../models/Tournament');
const TeamRegistration = require('../models/TeamRegistration');
const { HttpError } = require('../utils/errors');
const T = require('../utils/time');

// Trạng thái tính từ ngày, không lưu (tránh lệch dữ liệu)
function statusOf(t, today = T.nowVN().date) {
  if (today < t.startDate) {
    if (today > t.regDeadline) return { key: 'closed', label: 'Hết hạn đăng ký' };
    if (t.teamsCount >= t.maxTeams) return { key: 'full', label: 'Đã đủ đội' };
    return { key: 'open', label: 'Đang nhận đăng ký' };
  }
  if (today <= t.endDate) return { key: 'ongoing', label: 'Đang diễn ra' };
  return { key: 'finished', label: 'Đã kết thúc' };
}

const withStatus = (t) => ({ ...t, state: statusOf(t), spotsLeft: Math.max(0, t.maxTeams - t.teamsCount) });

async function listTournaments(filter = {}) {
  const list = await Tournament.find(filter).populate('branch').sort({ startDate: 1 }).lean();
  return list.map(withStatus);
}

async function getBySlug(slug) {
  const t = await Tournament.findOne({ slug: String(slug) }).populate('branch').lean();
  if (!t) throw new HttpError(404, 'Không tìm thấy giải đấu');
  return withStatus(t);
}

// Đăng ký đội:
// 1) Giữ một suất bằng cập nhật nguyên tử: chỉ tăng teamsCount khi còn chỗ và còn hạn.
// 2) Tạo phiếu đăng ký; nếu trùng (đã đăng ký / trùng tên đội) thì trả lại suất.
async function registerTeam({ slug, userId, teamName, members, phone, note }) {
  const name = String(teamName || '').trim();
  if (name.length < 2 || name.length > 40) throw new HttpError(400, 'Tên đội cần từ 2 đến 40 ký tự');
  const t = await Tournament.findOne({ slug: String(slug) });
  if (!t) throw new HttpError(404, 'Không tìm thấy giải đấu');

  const list = (Array.isArray(members) ? members : String(members || '').split(/\n|,/))
    .map((m) => String(m).trim()).filter(Boolean).slice(0, 10);
  if (list.length < t.teamSize) throw new HttpError(400, `Đội cần ít nhất ${t.teamSize} thành viên`);

  const today = T.nowVN().date;
  const slot = await Tournament.findOneAndUpdate(
    { _id: t._id, regDeadline: { $gte: today }, startDate: { $gt: today }, $expr: { $lt: ['$teamsCount', '$maxTeams'] } },
    { $inc: { teamsCount: 1 } },
    { new: true }
  );
  if (!slot) throw new HttpError(409, today > t.regDeadline || today >= t.startDate ? 'Giải đã hết hạn đăng ký' : 'Giải đã đủ số đội');

  try {
    return await TeamRegistration.create({
      tournament: t._id, user: userId, teamName: name, teamKey: name.toLowerCase(),
      members: list, phone: String(phone || '').trim(), note: String(note || '').slice(0, 200)
    });
  } catch (err) {
    await Tournament.updateOne({ _id: t._id }, { $inc: { teamsCount: -1 } });
    if (err.code === 11000) {
      const dupName = (err.keyPattern && err.keyPattern.teamKey) || /teamKey/.test(err.message);
      const msg = dupName ? 'Tên đội này đã có trong giải, hãy chọn tên khác' : 'Bạn đã đăng ký một đội cho giải này';
      throw new HttpError(409, msg);
    }
    throw err;
  }
}

async function cancelRegistration(regId, userId) {
  if (!mongoose.isValidObjectId(regId)) throw new HttpError(404, 'Không tìm thấy đăng ký');
  const reg = await TeamRegistration.findOne({ _id: regId, user: userId, isActive: true }).populate('tournament');
  if (!reg) throw new HttpError(404, 'Không tìm thấy đăng ký');
  if (T.nowVN().date > reg.tournament.regDeadline) throw new HttpError(400, 'Đã qua hạn đăng ký nên không hủy được');
  const r = await TeamRegistration.findOneAndUpdate({ _id: reg._id, isActive: true }, { $set: { status: 'cancelled', isActive: false } });
  if (r) await Tournament.updateOne({ _id: reg.tournament._id, teamsCount: { $gt: 0 } }, { $inc: { teamsCount: -1 } });
  return reg;
}

const teamsOf = (tournamentId) =>
  TeamRegistration.find({ tournament: tournamentId, isActive: true }).sort({ createdAt: 1 }).select('teamName members createdAt user').lean();

const myRegistrations = (userId) =>
  TeamRegistration.find({ user: userId, isActive: true }).populate({ path: 'tournament', populate: { path: 'branch' } }).sort({ createdAt: -1 }).lean();

const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

module.exports = { statusOf, listTournaments, getBySlug, registerTeam, cancelRegistration, teamsOf, myRegistrations, slugify };
