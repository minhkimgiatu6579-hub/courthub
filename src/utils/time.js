// Mọi tính toán ngày giờ dùng giờ Việt Nam, vì server (Render) chạy giờ UTC.
const TZ = 'Asia/Ho_Chi_Minh';
const pad = (n) => String(n).padStart(2, '0');

function nowVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  let hour = parseInt(get('hour'), 10);
  if (hour === 24) hour = 0;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour, minute: parseInt(get('minute'), 10) };
}

function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function addDays(s, n) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 0 = Chủ nhật ... 6 = Thứ bảy
function dayOfWeek(s) {
  return new Date(`${s}T00:00:00Z`).getUTCDay();
}

// Thời điểm bắt đầu của một khung giờ (giờ Việt Nam = UTC+7)
function slotStart(date, hour) {
  return new Date(`${date}T${pad(hour)}:00:00+07:00`);
}

// Khung giờ đã qua (hoặc đang diễn ra) thì không đặt được nữa
function isPast(date, hour) {
  const n = nowVN();
  return date < n.date || (date === n.date && hour <= n.hour);
}

function formatDate(s) {
  if (!isValidDate(s)) return s;
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

module.exports = { nowVN, isValidDate, addDays, dayOfWeek, slotStart, isPast, formatDate, pad, WEEKDAYS };
