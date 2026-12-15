// Nội dung các email CourtHub gửi cho khách.
const QRCode = require('qrcode');
const Booking = require('../models/Booking');
const User = require('../models/User');
const T = require('../utils/time');
const C = require('../config/constants');
const mail = require('./mailService');

const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const site = () => (process.env.APP_URL || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/$/, '');

// Khung thư chung: đầu thư xanh rừng, nút vàng chanh
function layout(title, body, cta) {
  return `<!doctype html><html><body style="margin:0;background:#f4f1e8;font-family:Arial,Helvetica,sans-serif;color:#15241a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1e8;padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdf8;border-radius:16px;overflow:hidden;border:1px solid #e2dccb">
    <tr><td style="background:#172014;padding:22px 28px;color:#f2f4ec;font-size:20px;font-weight:bold">Court<span style="color:#d4e030">Hub</span></td></tr>
    <tr><td style="padding:28px">
      <h1 style="margin:0 0 14px;font-size:22px;color:#15241a">${esc(title)}</h1>
      ${body}
      ${cta ? `<p style="margin:26px 0 6px"><a href="${esc(cta.href)}" style="background:#d4e030;color:#18200f;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px;display:inline-block">${esc(cta.label)}</a></p>` : ''}
    </td></tr>
    <tr><td style="padding:18px 28px;background:#f2eee3;color:#5b6858;font-size:12px">CourtHub · Hotline 028 3822 0001 · hello@courthub.vn<br>Bạn nhận email này vì đã thao tác trên CourtHub.</td></tr>
  </table></td></tr></table></body></html>`;
}

const rows = (pairs) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:15px">${
  pairs.map(([k, v]) => `<tr><td style="padding:9px 0;border-bottom:1px solid #ece7da;color:#5b6858">${esc(k)}</td><td align="right" style="padding:9px 0;border-bottom:1px solid #ece7da;font-weight:bold">${esc(v)}</td></tr>`).join('')}</table>`;

async function groupDetails(bookingId) {
  const first = await Booking.findById(bookingId).populate({ path: 'court', populate: { path: 'branch' } }).populate('user', 'name email').lean();
  if (!first) return null;
  const items = first.group ? await Booking.find({ group: first.group }).sort({ startHour: 1 }).lean() : [first];
  return { first, items, from: items[0].startHour, to: items[items.length - 1].startHour + 1, total: items.reduce((s, x) => s + (x.price || 0), 0) };
}

// Thanh toán xong: gửi xác nhận kèm mã đặt sân và mã QR
async function bookingPaid(bookingId) {
  const g = await groupDetails(bookingId);
  if (!g || !g.first.user?.email) return;
  const { first, from, to, total } = g;
  const code = first.code;
  const qr = code ? await QRCode.toBuffer(`COURTHUB:${code}`, { width: 220, margin: 1, color: { dark: '#172014', light: '#ffffff' } }) : null;
  const body = `<p style="margin:0 0 16px">Chào ${esc(first.user.name)}, sân của bạn đã được xác nhận. Hẹn gặp bạn tại sân.</p>
    ${rows([['Sân', first.court.name], ['Chi nhánh', first.court.branch.name], ['Địa chỉ', first.court.branch.address], ['Ngày', `${T.WEEKDAYS[T.dayOfWeek(first.date)]}, ${T.formatDate(first.date)}`], ['Giờ', `${from}h - ${to}h`], ['Tổng tiền', money(total)]])}
    ${code ? `<p style="margin:22px 0 6px;color:#5b6858;font-size:13px">Mã đặt sân, đưa cho quầy lễ tân khi đến</p>
      <p style="margin:0;font-size:30px;font-weight:bold;letter-spacing:4px;color:#172014">${esc(code)}</p>
      <p style="margin:12px 0 0"><img src="cid:qr@courthub" width="160" height="160" alt="Mã QR ${esc(code)}" style="border-radius:8px"></p>` : ''}
    <p style="margin:18px 0 0;font-size:13px;color:#5b6858">Bạn có thể hủy miễn phí trước giờ chơi ${C.CANCEL_BEFORE_HOURS} tiếng trong mục "Lịch của tôi".</p>`;
  mail.sendLater({
    to: first.user.email, user: first.user._id, kind: 'booking-paid',
    subject: `Xác nhận đặt sân ${first.court.name} · ${T.formatDate(first.date)} ${from}h${code ? ' · ' + code : ''}`,
    html: layout('Đặt sân thành công', body, { href: `${site()}/bookings/${first._id}/checkout`, label: 'Xem mã đặt sân' }),
    text: `Đặt sân thành công: ${first.court.name}, ${T.formatDate(first.date)} ${from}h-${to}h, tổng ${money(total)}. Mã đặt sân: ${code || ''}`,
    attachments: qr ? [{ filename: `courthub-${code}.png`, content: qr, cid: 'qr@courthub' }] : undefined
  });
}

// Hủy lịch (khách tự hủy hoặc admin hủy)
async function bookingCancelled(bookingId, byAdmin) {
  const b = await Booking.findById(bookingId).populate({ path: 'court', populate: { path: 'branch' } }).populate('user', 'name email').lean();
  if (!b || !b.user?.email || b.status !== 'cancelled' || !b.paidAt) return;
  const wasPaid = Boolean(b.paidAt);
  const body = `<p style="margin:0 0 16px">Chào ${esc(b.user.name)}, lượt đặt dưới đây ${byAdmin ? 'đã được CourtHub hủy' : 'đã được hủy theo yêu cầu của bạn'}.</p>
    ${rows([['Sân', b.court.name], ['Ngày', T.formatDate(b.date)], ['Giờ', `${b.startHour}h - ${b.startHour + 1}h`], ['Số tiền', money(b.price)]])}
    ${wasPaid ? '<p style="margin:16px 0 0;font-size:13px;color:#5b6858">Khoản đã thanh toán sẽ được hoàn lại theo chính sách của CourtHub.</p>' : ''}`;
  mail.sendLater({
    to: b.user.email, user: b.user._id, kind: 'booking-cancelled',
    subject: `Đã hủy lịch ${b.court.name} · ${T.formatDate(b.date)} ${b.startHour}h`,
    html: layout('Lịch đặt sân đã được hủy', body, { href: `${site()}/courts`, label: 'Đặt sân khác' }),
    text: `Đã hủy lịch ${b.court.name} ${T.formatDate(b.date)} ${b.startHour}h.`
  });
}

// HLV nhận hoặc từ chối buổi học
async function lessonResponded(session) {
  const s = await session.populate([{ path: 'student', select: 'name email' }, { path: 'coach', populate: { path: 'branch' } }]);
  if (!s.student?.email) return;
  const ok = s.status === 'accepted';
  const body = `<p style="margin:0 0 16px">Chào ${esc(s.student.name)}, huấn luyện viên ${esc(s.coach.name)} ${ok ? 'đã nhận buổi học của bạn.' : 'chưa thể nhận buổi học này. Bạn có thể chọn giờ khác hoặc một huấn luyện viên khác.'}</p>
    ${rows([['Huấn luyện viên', s.coach.name], ['Môn', C.SPORTS[s.sport]], ['Ngày', T.formatDate(s.date)], ['Giờ', `${s.startHour}h - ${s.startHour + 1}h`], ['Chi nhánh', s.coach.branch.name], ['Học phí', money(s.price)]])}`;
  mail.sendLater({
    to: s.student.email, user: s.student._id, kind: 'lesson',
    subject: ok ? `HLV ${s.coach.name} đã nhận buổi học ${T.formatDate(s.date)} ${s.startHour}h` : `Buổi học ${T.formatDate(s.date)} ${s.startHour}h chưa được nhận`,
    html: layout(ok ? 'Buổi học đã được xác nhận' : 'Buổi học chưa được nhận', body, { href: `${site()}/${ok ? 'bookings/mine' : 'coaches'}`, label: ok ? 'Xem lịch của tôi' : 'Chọn giờ khác' }),
    text: `${ok ? 'Đã nhận' : 'Chưa nhận'} buổi học với ${s.coach.name} ${T.formatDate(s.date)} ${s.startHour}h.`
  });
}

// Đăng ký đội thành công
async function teamRegistered(reg) {
  const r = await reg.populate([{ path: 'user', select: 'name email' }, { path: 'tournament', populate: { path: 'branch' } }]);
  if (!r.user?.email) return;
  const t = r.tournament;
  const body = `<p style="margin:0 0 16px">Chào ${esc(r.user.name)}, đội <b>${esc(r.teamName)}</b> đã có tên trong ${esc(t.name)}.</p>
    ${rows([['Giải', t.name], ['Thời gian', `${T.formatDate(t.startDate)}${t.endDate !== t.startDate ? ' - ' + T.formatDate(t.endDate) : ''}`], ['Địa điểm', t.branch.name], ['Thành viên', r.members.join(', ')], ['Lệ phí', `${money(t.fee)} (đóng tại quầy)`]])}
    <p style="margin:16px 0 0;font-size:13px;color:#5b6858">Có thể hủy đăng ký trước ${T.formatDate(t.regDeadline)}.</p>`;
  mail.sendLater({
    to: r.user.email, user: r.user._id, kind: 'team',
    subject: `Đăng ký đội ${r.teamName} · ${t.name}`,
    html: layout('Đăng ký đội thành công', body, { href: `${site()}/tournaments/${t.slug}`, label: 'Xem giải đấu' }),
    text: `Đội ${r.teamName} đã đăng ký ${t.name}.`
  });
}

// Gói lỗi lại: email không bao giờ làm hỏng thao tác chính
const safe = (fn) => (...args) => { Promise.resolve().then(() => fn(...args)).catch((e) => console.error('Chuẩn bị email lỗi:', e.message)); };

module.exports = {
  bookingPaid: safe(bookingPaid),
  bookingCancelled: safe(bookingCancelled),
  lessonResponded: safe(lessonResponded),
  teamRegistered: safe(teamRegistered)
};
