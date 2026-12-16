// Trợ lý CourtHub.
// - Chế độ AI (có GROQ_API_KEY): mô hình hiểu câu tự nhiên và CHỌN các hàm bên dưới để tra dữ liệu thật.
// - Chế độ luật (không có khóa, mất mạng, hết lượt): tự phân tích câu bằng luật, gọi cùng các hàm đó.
// Hai chế độ dùng chung một bộ hàm, nên dữ liệu và quy tắc nghiệp vụ luôn giống nhau.
// AI không tự ghi dữ liệu: đặt sân, đặt buổi học, hủy lịch chỉ tạo NÚT; khách bấm thì web mới gọi API thật.
const Branch = require('../models/Branch');
const Booking = require('../models/Booking');
const Court = require('../models/Court');
const Product = require('../models/Product');
const C = require('../config/constants');
const T = require('../utils/time');
const P = require('../config/photos');
const booking = require('./bookingService');
const weather = require('./weatherService');
const matches = require('./matchService');
const racket = require('./racketService');
const tour = require('./tournamentService');
const coachSvc = require('./coachService');
const { FAQ, helpText } = require('./helpContent');

const strip = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const money = (n) => `${Number(n).toLocaleString('vi-VN')}đ`;
const short = (name) => String(name || '').replace('CourtHub ', '');
const dayLabel = (d) => {
  const today = T.nowVN().date;
  if (d === today) return 'Hôm nay';
  if (d === T.addDays(today, 1)) return 'Ngày mai';
  return `${T.WEEKDAYS[T.dayOfWeek(d)]} ${d.slice(8)}/${d.slice(5, 7)}`;
};

async function resolveBranch(name) {
  if (!name) return null;
  const branches = await Branch.find().lean();
  const n = strip(name).replace(/^q\.?\s*(\d)/, 'quan $1');
  return branches.find((b) => strip(b.name).includes(n) || n.includes(strip(short(b.name)))) || null;
}

// Thêm thẻ hiển thị (không trùng, tối đa 6)
function addCard(ctx, card) {
  if (ctx.cards.length >= 6 || ctx.cards.some((c) => c.key === card.key)) return;
  ctx.cards.push(card);
}

// ================= CÁC HÀM (dùng chung cho AI và chế độ luật) =================
const tools = {
  async get_help() {
    return { guide: helpText, hotline: '028 3822 0001' };
  },

  async find_available_slots(args, ctx) {
    const date = T.isValidDate(args.date) ? args.date : T.nowVN().date;
    const branch = await resolveBranch(args.branch);
    const sport = C.SPORTS[args.sport] ? args.sport : undefined;
    const data = await booking.availability({ date, branch: branch?._id, sport, userId: ctx.user?.id });
    const hour = Number.isInteger(Number(args.hour)) && args.hour !== null && args.hour !== undefined && args.hour !== '' ? Number(args.hour) : null;
    const from = Number.isInteger(args.from_hour) ? args.from_hour : 0;
    const to = Number.isInteger(args.to_hour) ? args.to_hour : 24;
    let rows = data.rows;
    if (typeof args.indoor === 'boolean') rows = rows.filter((r) => r.indoor === args.indoor);
    const courts = await Court.find({ _id: { $in: rows.map((r) => r.id) } }).select('name sport image').lean();
    const info = new Map(courts.map((c) => [String(c._id), c]));

    const result = [];
    for (const r of rows) {
      const free = r.cells.filter((c) => c.state === 'free' && c.hour >= from && c.hour < to);
      const c = info.get(String(r.id)) || { sport: r.sport, name: r.name };
      if (hour !== null) {
        const cell = free.find((x) => x.hour === hour);
        if (!cell) continue;
        result.push({ courtId: String(r.id), name: r.name, branch: short(r.branch), indoor: r.indoor, hour, price: cell.price });
        addCard(ctx, {
          key: `court-${r.id}-${date}-${hour}`, kind: 'court', title: r.name, image: P.court(c),
          sub: `${short(r.branch)} · ${r.indoor ? 'Trong nhà' : 'Ngoài trời'}`,
          meta: `${dayLabel(date)} · ${hour}h - ${hour + 1}h`, price: money(cell.price),
          href: `/courts/${r.id}?date=${date}`,
          action: { type: 'book', courtId: String(r.id), date, hour, label: 'Giữ chỗ' }
        });
      } else if (free.length) {
        result.push({ courtId: String(r.id), name: r.name, branch: short(r.branch), indoor: r.indoor, freeHours: free.map((x) => x.hour).slice(0, 8) });
        addCard(ctx, {
          key: `court-${r.id}-${date}`, kind: 'court', title: r.name, image: P.court(c),
          sub: `${short(r.branch)} · ${r.indoor ? 'Trong nhà' : 'Ngoài trời'}`,
          meta: `${dayLabel(date)} · trống ${free.slice(0, 6).map((x) => x.hour + 'h').join(', ')}${free.length > 6 ? '…' : ''}`,
          price: `từ ${money(Math.min(...free.map((x) => x.price)))}`, href: `/courts/${r.id}?date=${date}`,
          action: { type: 'link', href: `/courts/${r.id}?date=${date}`, label: 'Chọn giờ' }
        });
      }
      if (result.length >= 6) break;
    }
    return { date, count: result.length, courts: result };
  },

  async get_weather(args) {
    const date = T.isValidDate(args.date) ? args.date : T.nowVN().date;
    const branch = (await resolveBranch(args.branch)) || (await Branch.findOne().lean());
    const w = await weather.getDayForecast(branch, date).catch(() => null);
    if (!w) return { available: false, note: 'Chưa lấy được dự báo thời tiết (chỉ có dự báo trong 14 ngày tới, hoặc mạng đang lỗi).' };
    const evening = w.hourly.filter((h) => h.hour >= 17 && h.hour <= 21).map((h) => ({ hour: h.hour, rain: h.rain }));
    return { available: true, date, branch: branch.name, maxRain: w.maxRain, tempMax: w.tempMax, eveningRain: evening };
  },

  async recommend_rackets(args, ctx) {
    const products = await Product.find({ stock: { $gt: 0 } }).lean();
    const prefs = {
      sport: ['badminton', 'pickleball'].includes(args.sport) ? args.sport : undefined,
      level: C.LEVELS[args.level] ? args.level : 'beginner',
      style: C.STYLES[args.style] ? args.style : 'all-round',
      budget: Number(args.budget) || 0
    };
    const list = racket.recommend(products, prefs, 3);
    list.forEach((p) => addCard(ctx, {
      key: `racket-${p._id}`, kind: 'racket', title: p.name, image: P.product(p), sub: `${p.brand} · ${C.LEVELS[p.level]} · ${C.STYLES[p.style]}`,
      meta: (p.reasons || []).slice(0, 2).join(' · '), price: money(p.price), href: `/shop?brand=${encodeURIComponent(p.brand)}`,
      action: { type: 'link', href: `/shop?brand=${encodeURIComponent(p.brand)}`, label: 'Xem vợt' }
    }));
    return { rackets: list.map((p) => ({ name: p.name, brand: p.brand, price: p.price, level: p.level, style: p.style, reasons: p.reasons })) };
  },

  async find_matches(args, ctx) {
    const list = (await matches.listOpenMatches({ sport: C.SPORTS[args.sport] ? args.sport : undefined, date: args.date, userId: ctx.user?.id }))
      .filter((m) => m.spotsLeft > 0).slice(0, 5);
    list.forEach((m) => addCard(ctx, {
      key: `match-${m._id}`, kind: 'match', title: `Kèo ${C.SPORTS[m.sport].toLowerCase()} · ${m.court.name}`, image: P.court(m.court),
      sub: `${dayLabel(m.date)} · ${m.startHour}h · ${C.LEVELS[m.level]}`, meta: m.note || '', price: `còn ${m.spotsLeft} chỗ`,
      href: '/matches', action: { type: 'link', href: '/matches', label: 'Tham gia' }
    }));
    return { matches: list.map((m) => ({ court: m.court.name, date: m.date, hour: m.startHour, level: m.level, spotsLeft: m.spotsLeft, note: m.note })) };
  },

  async find_tournaments(args, ctx) {
    const filter = C.SPORTS[args.sport] ? { sport: args.sport } : {};
    let list = (await tour.listTournaments(filter)).filter((t) => t.state.key !== 'finished');
    if (args.only_open) list = list.filter((t) => t.state.key === 'open');
    list.slice(0, 4).forEach((t) => addCard(ctx, {
      key: `tour-${t._id}`, kind: 'tournament', title: t.name, image: P.tournament(t),
      sub: `${t.internal ? 'Giải nội bộ' : 'Giải mở rộng'} · ${C.SPORTS[t.sport]} · ${short(t.branch.name)}`,
      meta: `${T.formatDate(t.startDate)} · ${t.state.label}`, price: t.state.key === 'open' ? `còn ${t.spotsLeft}/${t.maxTeams} suất` : '',
      href: `/tournaments/${t.slug}`, action: { type: 'link', href: `/tournaments/${t.slug}`, label: t.state.key === 'open' ? 'Đăng ký đội' : 'Xem giải' }
    }));
    return { tournaments: list.slice(0, 6).map((t) => ({ name: t.name, sport: t.sport, internal: t.internal, start: t.startDate, regDeadline: t.regDeadline, status: t.state.label, spotsLeft: t.spotsLeft, fee: t.fee, prize: t.prize })) };
  },

  async find_coaches(args, ctx) {
    const branch = await resolveBranch(args.branch);
    let list = await coachSvc.listCoaches({ sport: args.sport, branch: branch?._id });
    if (C.LEVELS[args.level]) list = list.filter((c) => c.levels.includes(args.level));
    const date = T.isValidDate(args.date) ? args.date : null;
    const hour = Number.isInteger(args.hour) ? args.hour : null;
    const out = [];
    for (const c of list.slice(0, 4)) {
      let action = { type: 'link', href: `/coaches/${c._id}`, label: 'Xem lịch trống' };
      let meta = `${c.experienceYears} năm kinh nghiệm · dạy ${c.levels.map((l) => C.LEVELS[l].toLowerCase()).join(', ')}`;
      if (date && hour !== null) {
        const slot = (await coachSvc.coachDay(c._id, date)).find((s) => s.hour === hour);
        if (slot && slot.state === 'free') {
          meta = `${dayLabel(date)} · ${hour}h còn trống`;
          action = { type: 'lesson', coachId: String(c._id), date, hour, sport: C.SPORTS[args.sport] && c.sports.includes(args.sport) ? args.sport : c.sports[0], label: 'Đặt buổi học' };
        } else meta = `${dayLabel(date)} · ${hour}h đã kín`;
      }
      addCard(ctx, {
        key: `coach-${c._id}`, kind: 'coach', title: c.name, initials: c.name.trim().split(/\s+/).pop().charAt(0),
        sub: `${c.sports.map((s) => C.SPORTS[s]).join(', ')} · ${short(c.branch.name)}`, meta, price: `${money(c.pricePerHour)}/giờ`,
        href: `/coaches/${c._id}`, action
      });
      out.push({ coachId: String(c._id), name: c.name, sports: c.sports, levels: c.levels, branch: c.branch.name, pricePerHour: c.pricePerHour, experienceYears: c.experienceYears, bio: c.bio });
    }
    return { count: list.length, coaches: out };
  },

  async get_coach_slots(args) {
    const c = await coachSvc.getCoach(args.coachId).catch(() => null);
    if (!c) return { ok: false, reason: 'Không tìm thấy huấn luyện viên.' };
    const date = T.isValidDate(args.date) ? args.date : T.nowVN().date;
    const slots = await coachSvc.coachDay(c._id, date);
    return { coach: c.name, date, freeHours: slots.filter((s) => s.state === 'free').map((s) => s.hour) };
  },

  async propose_lesson(args, ctx) {
    if (!ctx.user) return { ok: false, reason: 'Người dùng chưa đăng nhập, hãy nhắc họ đăng nhập trước.' };
    const c = await coachSvc.getCoach(args.coachId).catch(() => null);
    if (!c) return { ok: false, reason: 'Không tìm thấy huấn luyện viên.' };
    const hour = Number(args.hour);
    const slot = T.isValidDate(args.date) && (await coachSvc.coachDay(c._id, args.date)).find((s) => s.hour === hour);
    if (!slot || slot.state !== 'free') return { ok: false, reason: 'Giờ này HLV không còn trống.' };
    const sport = c.sports.includes(args.sport) ? args.sport : c.sports[0];
    addCard(ctx, {
      key: `coach-${c._id}`, kind: 'coach', title: c.name, initials: c.name.trim().split(/\s+/).pop().charAt(0),
      sub: `${C.SPORTS[sport]} · ${short(c.branch.name)}`, meta: `${dayLabel(args.date)} · ${hour}h - ${hour + 1}h`, price: `${money(c.pricePerHour)}/giờ`,
      href: `/coaches/${c._id}`, action: { type: 'lesson', coachId: String(c._id), date: args.date, hour, sport, note: String(args.note || '').slice(0, 200), label: 'Đặt buổi học' }
    });
    return { ok: true, note: 'Đã hiện nút "Đặt buổi học". Hãy bảo khách bấm nút, KHÔNG nói là đã đặt xong.' };
  },

  async propose_booking(args, ctx) {
    if (!ctx.user) return { ok: false, reason: 'Người dùng chưa đăng nhập, hãy nhắc họ đăng nhập trước khi đặt.' };
    const data = await booking.getSlots(args.courtId, args.date, ctx.user.id).catch((e) => ({ error: e.message }));
    if (data.error) return { ok: false, reason: data.error };
    const slot = data.slots.find((s) => s.hour === Number(args.hour));
    if (!slot || slot.state !== 'free') return { ok: false, reason: 'Khung giờ này không còn trống.' };
    const court = await Court.findById(args.courtId).populate('branch').lean();
    addCard(ctx, {
      key: `court-${args.courtId}-${args.date}-${args.hour}`, kind: 'court', title: court.name, image: P.court(court),
      sub: `${short(court.branch.name)} · ${court.indoor ? 'Trong nhà' : 'Ngoài trời'}`, meta: `${dayLabel(args.date)} · ${args.hour}h - ${Number(args.hour) + 1}h`,
      price: money(slot.price), href: `/courts/${court._id}?date=${args.date}`,
      action: { type: 'book', courtId: String(court._id), date: args.date, hour: Number(args.hour), label: 'Giữ chỗ' }
    });
    return { ok: true, note: 'Đã hiện nút "Giữ chỗ". Hãy bảo khách bấm nút, KHÔNG nói là đã đặt xong.' };
  },

  async get_my_bookings(_args, ctx) {
    if (!ctx.user) return { ok: false, reason: 'Người dùng chưa đăng nhập.' };
    const list = (await booking.listMyBookings(ctx.user.id)).filter((b) => ['pending', 'confirmed'].includes(b.status) && b.date >= T.nowVN().date).slice(0, 5);
    list.forEach((b) => addCard(ctx, {
      key: `mine-${b._id}`, kind: 'booking', title: b.court.name, image: P.court(b.court),
      sub: `${dayLabel(b.date)} · ${b.startHour}h - ${b.startHour + 1}h`, meta: b.status === 'confirmed' ? 'Đã xác nhận' : 'Đang giữ chỗ', price: money(b.price),
      href: '/bookings/mine',
      action: b.status === 'pending' ? { type: 'link', href: `/bookings/${b._id}/checkout`, label: 'Thanh toán' }
        : b.canCancel ? { type: 'cancel', bookingId: String(b._id), label: 'Hủy lịch này' } : { type: 'link', href: '/bookings/mine', label: 'Xem lịch' }
    }));
    return { bookings: list.map((b) => ({ id: String(b._id), court: b.court.name, date: b.date, hour: b.startHour, status: b.status, canCancel: b.canCancel })) };
  },

  async propose_cancel(args, ctx) {
    if (!ctx.user) return { ok: false, reason: 'Người dùng chưa đăng nhập.' };
    const b = await Booking.findOne({ _id: args.bookingId, user: ctx.user.id, isActive: true }).populate('court').catch(() => null);
    if (!b) return { ok: false, reason: 'Không tìm thấy lượt đặt.' };
    addCard(ctx, {
      key: `mine-${b._id}`, kind: 'booking', title: b.court.name, image: P.court(b.court), sub: `${dayLabel(b.date)} · ${b.startHour}h`,
      meta: 'Bấm để hủy', price: money(b.price), href: '/bookings/mine', action: { type: 'cancel', bookingId: String(b._id), label: 'Xác nhận hủy' }
    });
    return { ok: true, note: 'Đã hiện nút "Xác nhận hủy". Hãy bảo khách bấm nút, KHÔNG nói là đã hủy.' };
  }
};

const sp = { type: 'string', enum: ['badminton', 'pickleball', 'football'] };
const str = { type: 'string' };
const int = { type: 'integer' };
const day = { type: 'string', description: 'YYYY-MM-DD' };
const lvl = { type: 'string', enum: ['beginner', 'intermediate', 'advanced'] };
const fn = (name, description, properties, required = []) => ({ name, description, parameters: { type: 'object', properties, required } });
const rawSchemas = [
  fn('get_help', 'Hướng dẫn dùng web, quy định đặt/hủy, giá, giờ mở cửa.', {}),
  fn('find_available_slots', 'Tìm sân trống (badminton=cầu lông, football=bóng đá mini).', { sport: sp, date: day, hour: int, from_hour: int, to_hour: int, indoor: { type: 'boolean' }, branch: str }),
  fn('get_weather', 'Khả năng mưa trong ngày.', { date: day, branch: str }),
  fn('recommend_rackets', 'Gợi ý vợt.', { sport: { type: 'string', enum: ['badminton', 'pickleball'] }, level: lvl, style: { type: 'string', enum: ['attack', 'control', 'all-round'] }, budget: int }),
  fn('find_matches', 'Kèo ghép còn chỗ.', { sport: sp, date: day }),
  fn('find_tournaments', 'Giải đấu đang/sắp diễn ra.', { sport: sp, only_open: { type: 'boolean' } }),
  fn('find_coaches', 'Tìm HLV; có date+hour thì kiểm tra HLV trống.', { sport: sp, branch: str, level: lvl, date: day, hour: int }),
  fn('get_coach_slots', 'Giờ trống của một HLV.', { coachId: str, date: day }, ['coachId']),
  fn('propose_lesson', 'Hiện nút đặt buổi học với HLV.', { coachId: str, date: day, hour: int, sport: sp, note: str }, ['coachId', 'date', 'hour']),
  fn('propose_booking', 'Hiện nút giữ chỗ một sân.', { courtId: str, date: day, hour: int }, ['courtId', 'date', 'hour']),
  fn('get_my_bookings', 'Lượt đặt sắp tới của khách.', {}),
  fn('propose_cancel', 'Hiện nút hủy một lượt đặt.', { bookingId: str }, ['bookingId'])
];
// Mô hình hay gửi null cho tham số không bắt buộc: cho phép null để Groq không từ chối
const toolSchemas = rawSchemas.map((f) => {
  const props = {};
  for (const [k, v] of Object.entries(f.parameters.properties)) {
    props[k] = f.parameters.required.includes(k) ? v : { ...v, type: [v.type, 'null'], ...(v.enum ? { enum: [...v.enum, null] } : {}) };
  }
  return { type: 'function', function: { ...f, parameters: { ...f.parameters, properties: props } } };
});


// ================= CHẾ ĐỘ AI (Groq, function calling) =================
function systemPrompt(user) {
  const n = T.nowVN();
  const week = Array.from({ length: 7 }, (_, i) => { const d = T.addDays(n.date, i); return `${T.WEEKDAYS[T.dayOfWeek(d)]} ${d}`; }).join(', ');
  return `Bạn là trợ lý CourtHub (đặt sân cầu lông, pickleball, bóng đá mini; chi nhánh Quận 1, Quận 7, Thủ Đức, TP.HCM).
Bây giờ ${n.hour}h ${T.WEEKDAYS[T.dayOfWeek(n.date)]} ${n.date}. 7 ngày tới: ${week}. Khách ${user ? 'đã đăng nhập, tên ' + user.name : 'chưa đăng nhập'}.
Quy tắc: trả lời tiếng Việt, xưng "mình", 1-3 câu, văn bản thường (không markdown, không dấu *). Giao diện tự hiện thẻ kết quả nên đừng liệt kê lại.
Chỉ dùng dữ liệu từ hàm, không bịa. Thiếu môn hoặc ngày thì hỏi lại. "7h tối"=19; tối 17-23, chiều 13-17, sáng 6-11; "cuối tuần"=thứ bảy gần nhất.
Cầu lông/pickleball tối đa 4 người/sân; nhóm từ 6 người gợi ý bóng đá mini. Sân ngoài trời mà mưa cao thì nhắc.
Không tự đặt/hủy: dùng propose_booking, propose_lesson, propose_cancel để hiện nút rồi bảo khách bấm. Hỏi cách dùng web thì gọi get_help.`;
}

async function callGroq(messages) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({ model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b', messages, tools: toolSchemas, tool_choice: 'auto', temperature: 0.2, max_tokens: 500,
      // gpt-oss là mô hình có bước suy luận: để mức thấp cho nhanh và tiết kiệm token (gói miễn phí 8.000 token/phút)
      ...(/gpt-oss/.test(process.env.GROQ_MODEL || 'openai/gpt-oss-120b') ? { reasoning_effort: 'low', include_reasoning: false } : {}) }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).error?.message || ''; } catch (e) { /* bỏ qua */ }
    throw new Error(`Groq HTTP ${res.status} ${detail}`.trim());
  }
  return (await res.json()).choices[0].message;
}

async function chatWithAI(message, history, ctx) {
  const messages = [{ role: 'system', content: systemPrompt(ctx.user) }, ...history, { role: 'user', content: message }];
  for (let round = 0; round < 5; round++) {
    const msg = await callGroq(messages);
    if (!msg.tool_calls || !msg.tool_calls.length) {
      return String(msg.content || 'Mình chưa hiểu ý bạn, bạn nói rõ hơn giúp mình nhé.').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim();
    }
    messages.push(msg);
    for (const call of msg.tool_calls) {
      let result;
      try {
        const fn = tools[call.function.name];
        result = fn ? await fn(JSON.parse(call.function.arguments || '{}'), ctx) : { error: 'Hàm không tồn tại' };
      } catch (err) {
        result = { error: err.message };
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 2500) });
    }
  }
  return 'Mình chưa xử lý xong yêu cầu này, bạn thử hỏi đơn giản hơn nhé.';
}

// ================= CHẾ ĐỘ LUẬT (không cần mạng) =================
const WEEKDAY_WORDS = [['chu nhat', 0], ['cn', 0], ['thu hai', 1], ['thu 2', 1], ['t2', 1], ['thu ba', 2], ['thu 3', 2], ['t3', 2], ['thu tu', 3], ['thu 4', 3], ['t4', 3], ['thu nam', 4], ['thu 5', 4], ['t5', 4], ['thu sau', 5], ['thu 6', 5], ['t6', 5], ['thu bay', 6], ['thu 7', 6], ['t7', 6]];

function parseDate(text) {
  const today = T.nowVN().date;
  if (/hom nay|toi nay|chieu nay|sang nay|trua nay|bay gio|luc nay/.test(text)) return today;
  if (/ngay kia|ngay mot|\bmot\b/.test(text)) return T.addDays(today, 2);
  if (/ngay mai|\bmai\b/.test(text)) return T.addDays(today, 1);
  if (/cuoi tuan/.test(text)) {
    const dow = T.dayOfWeek(today);
    return dow === 6 || dow === 0 ? today : T.addDays(today, 6 - dow);
  }
  for (const [w, d] of WEEKDAY_WORDS) {
    if (new RegExp(`(^|\\s)${w}(\\s|$|[,.?!])`).test(text)) {
      const diff = (d - T.dayOfWeek(today) + 7) % 7;
      return T.addDays(today, diff + (/tuan sau|tuan toi/.test(text) && diff < 7 ? 7 : 0));
    }
  }
  const m = text.match(/(\d{1,2})\s*[\/-]\s*(\d{1,2})/);
  if (m) {
    const year = Number(today.slice(0, 4));
    const mk = (y) => `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    let d = mk(year);
    if (T.isValidDate(d) && d < today) d = mk(year + 1);
    if (T.isValidDate(d)) return d;
  }
  return null;
}

// raw: chữ thường CÒN DẤU, để phân biệt "tối" với "tôi", "sáng" với "sang"
function parsePeriod(raw) {
  if (/tối|đêm/.test(raw)) return { name: 'tối', from: 17, to: 23 };
  if (/chiều/.test(raw)) return { name: 'chiều', from: 13, to: 17 };
  if (/sáng/.test(raw)) return { name: 'sáng', from: 6, to: 11 };
  if (/trưa/.test(raw)) return { name: 'trưa', from: 11, to: 13 };
  return null;
}

function parseHour(raw) {
  const text = strip(raw);
  const m = text.match(/(\d{1,2})\s*(?:h|g|gio|:\d{2})(?![a-z])/);
  if (!m) return null;
  let h = Number(m[1]);
  if (h < 12 && /tối|chiều|đêm/.test(raw)) h += 12;
  return h >= 0 && h <= 23 ? h : null;
}

function parseSport(text) {
  if (/cau long|badminton/.test(text)) return 'badminton';
  if (/pickle|pick\b|pic\b/.test(text)) return 'pickleball';
  if (/bong da|da bong|\bda banh|futsal|san 5|san bong/.test(text)) return 'football';
  return undefined;
}

function parseBranch(text) {
  if (/quan 1\b|\bq\.?\s?1\b/.test(text)) return 'Quận 1';
  if (/quan 7\b|\bq\.?\s?7\b/.test(text)) return 'Quận 7';
  if (/thu duc/.test(text)) return 'Thủ Đức';
  return undefined;
}

const parseIndoor = (text) => (/trong nha/.test(text) ? true : /ngoai troi/.test(text) ? false : undefined);
const parseLevel = (text) => (/moi choi|nguoi moi|moi tap|moi bat dau|beginner|chua biet/.test(text) ? 'beginner' : /trung binh|kha\b|on on/.test(text) ? 'intermediate' : /gioi|nang cao|chuyen nghiep|thi dau/.test(text) ? 'advanced' : undefined);
const parsePeople = (text) => { const m = text.match(/(\d{1,2})\s*(nguoi|dua|ban|thang|anh em|chi em)/); return m ? Number(m[1]) : null; };

function parseBudget(text) {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(tr|trieu|k\b|nghin|ngan)/);
  if (!m) return 0;
  const v = Number(m[1].replace(',', '.'));
  return /tr/.test(m[2]) ? v * 1000000 : v * 1000;
}

// Ghép thông tin từ câu trước khi câu hiện tại thiếu (ví dụ: "còn 8h thì sao?")
function parseAll(raw, prevRaw) {
  const text = strip(raw);
  const cur = { date: parseDate(text), hour: parseHour(raw), period: parsePeriod(raw), sport: parseSport(text), branch: parseBranch(text), indoor: parseIndoor(text), level: parseLevel(text), people: parsePeople(text) };
  if (prevRaw && /thi sao|con .*khong|the con|vay con|^con\b|^the\b|doi sang|chuyen sang|^neu|^vay\b|^con gio/.test(text)) {
    const prev = parseAll(prevRaw);
    for (const k of Object.keys(cur)) if (cur[k] === null || cur[k] === undefined) cur[k] = prev[k];
    if (parseHour(raw) !== null) cur.period = null;
  }
  return cur;
}

const HOW_TO = /lam sao|lam the nao|cach (nao|de|dat|huy|dang)|the nao de|huong dan|o dau|bao lau|duoc khong|co duoc|quy dinh|chinh sach|la gi|nhu the nao/;

async function chatWithRules(message, history, ctx) {
  const raw = message.toLowerCase();
  const text = strip(message);
  const prevUser = [...history].reverse().find((h) => h.role === 'user');
  const q = parseAll(raw, prevUser && prevUser.content.toLowerCase());
  const rainWords = /mưa|thời tiết|trời|nắng/.test(raw);
  const concrete = q.sport || q.date || q.hour !== null || q.period;
  const community = /giai\b|\bhlv\b|huan luyen|\bkeo\b/.test(text);

  // 0) Chào hỏi, cảm ơn
  if (/^(xin chao|chao|hello|hi|alo|hey)\b/.test(text) && text.split(' ').length <= 4) {
    return `Chào ${ctx.user ? ctx.user.name.split(' ').pop() : 'bạn'}! Bạn muốn chơi môn gì, vào hôm nào? Ví dụ: "Tối mai 7h còn sân cầu lông trong nhà không?"`;
  }
  if (/cam on|thank|thanks|tks/.test(text)) return 'Không có gì! Chúc bạn chơi vui, cần gì cứ hỏi mình nhé.';

  // 1) Câu hỏi cách dùng web (hỏi "làm sao", "ở đâu"...) hoặc quy định chung
  const faq = FAQ.find((f) => f.keys.test(text));
  if (faq && (HOW_TO.test(text) || (['hours', 'account', 'pay'].includes(faq.id) && !community) || (faq.id === 'price' && !concrete))) return faq.answer;

  // 2) Giải đấu
  if (/giai\b|giai dau|thi dau|dang ky doi|tournament/.test(text)) {
    const r = await tools.find_tournaments({ sport: q.sport, only_open: /con suat|con nhan|dang ky/.test(text) }, ctx);
    if (!r.tournaments.length) return 'Hiện chưa có giải nào phù hợp. Bạn xem mục "Giải đấu" để cập nhật nhé.';
    const open = r.tournaments.filter((t) => t.status === 'Đang nhận đăng ký').length;
    return `Có ${r.tournaments.length} giải${q.sport ? ' ' + C.SPORTS[q.sport].toLowerCase() : ''} đang và sắp diễn ra${open ? `, ${open} giải còn nhận đăng ký` : ''}. Bấm vào thẻ để xem chi tiết và đăng ký đội.`;
  }

  // 3) Huấn luyện viên
  if (/\bhlv\b|huan luyen|thay day|co day|nguoi day|hoc (danh|choi|cau|pickle|da|bong)|muon hoc|coach|day kem/.test(text)) {
    if (/dang ky lam|tro thanh|muon day|lam hlv/.test(text)) return FAQ.find((f) => f.id === 'coach').answer;
    const r = await tools.find_coaches({ sport: q.sport, branch: q.branch, level: q.level, date: q.date, hour: q.hour }, ctx);
    if (!r.count) return 'Chưa có huấn luyện viên phù hợp. Bạn thử bỏ bớt điều kiện (môn, chi nhánh) nhé.';
    let reply = `Có ${r.count} huấn luyện viên${q.sport ? ' ' + C.SPORTS[q.sport].toLowerCase() : ''}${q.level ? ' dạy ' + C.LEVELS[q.level].toLowerCase() : ''}${q.branch ? ' ở ' + q.branch : ''}.`;
    reply += q.date && q.hour !== null ? (ctx.user ? ` Mình đã kiểm tra lịch lúc ${q.hour}h ${dayLabel(q.date).toLowerCase()}, HLV nào trống sẽ có nút "Đặt buổi học".` : ' Bạn đăng nhập để đặt buổi học nhé.') : ' Bấm "Xem lịch trống" để chọn giờ học.';
    return reply;
  }

  // 4) Vợt
  if (/\bvot\b|racket|paddle/.test(text)) {
    const level = q.level || 'beginner';
    const style = /tan cong|dap|smash|\bcong\b/.test(text) ? 'attack' : /kiem soat|phong thu|deu tay|dieu cau/.test(text) ? 'control' : 'all-round';
    const sport = q.sport === 'pickleball' ? 'pickleball' : 'badminton';
    const r = await tools.recommend_rackets({ sport, level, style, budget: parseBudget(text) }, ctx);
    if (!r.rackets.length) return 'Chưa có vợt phù hợp với ngân sách này, bạn thử tăng ngân sách hoặc xem "Cửa hàng vợt" nhé.';
    return `Đây là ${r.rackets.length} cây ${sport === 'pickleball' ? 'vợt pickleball' : 'vợt cầu lông'} hợp với người ${C.LEVELS[level].toLowerCase()}, lối chơi ${C.STYLES[style].toLowerCase()}${parseBudget(text) ? ', trong ngân sách ' + money(parseBudget(text)) : ''}. Có thể giữ hàng và nhận tại sân.`;
  }

  // 5) Thời tiết (dùng chữ có dấu để không nhầm "mưa" với "mua")
  if (rainWords && !/san|dat/.test(text) && !q.sport && !q.people) {
    const date = q.date || T.nowVN().date;
    const w = await tools.get_weather({ date, branch: q.branch });
    if (!w.available) return w.note;
    return `${dayLabel(date)}${q.branch ? ' ở ' + q.branch : ''}: khả năng mưa cao nhất ${w.maxRain}%, nhiệt độ tối đa khoảng ${Math.round(w.tempMax)}°C. ` +
      (w.maxRain >= 50 ? 'Khả năng mưa khá cao, bạn nên chọn sân trong nhà.' : 'Thời tiết khá thuận lợi cho sân ngoài trời.');
  }

  // 6) Kèo ghép
  if (/ghep keo|\bkeo\b|tim ban|ban choi|doi thu|thieu nguoi|choi cung/.test(text)) {
    const r = await tools.find_matches({ sport: q.sport, date: q.date }, ctx);
    if (!r.matches.length) return 'Hiện chưa có kèo nào còn chỗ. ' + FAQ.find((f) => f.id === 'match').answer;
    return `Có ${r.matches.length} kèo đang cần thêm người. Bấm "Tham gia" để vào kèo.`;
  }

  // 7) Lịch của tôi, hủy lịch
  if (/lich cua toi|toi da dat|minh da dat|lich da dat|xem lich|huy (lich|san|dat)/.test(text)) {
    const r = await tools.get_my_bookings({}, ctx);
    if (r.ok === false) return 'Bạn đăng nhập để mình xem lịch của bạn nhé.';
    if (!r.bookings.length) return 'Bạn chưa có lượt đặt nào sắp tới.';
    return /huy/.test(text) ? `Đây là ${r.bookings.length} lượt đặt sắp tới của bạn. Bấm "Hủy lịch này" ở lượt muốn hủy (chỉ hủy được trước giờ chơi ${C.CANCEL_BEFORE_HOURS} tiếng).` : `Bạn có ${r.bookings.length} lượt đặt sắp tới.`;
  }

  // 8) Tìm sân trống / đặt sân
  if (q.sport || q.hour !== null || q.period || q.date || /\bsan\b|dat|trong|book|choi|danh/.test(text)) {
    const date = q.date || T.nowVN().date;
    let sport = q.sport;
    let note = '';
    if (q.people && q.people >= 6 && sport !== 'football') {
      note = `Nhóm ${q.people} người hợp với sân bóng đá mini hơn (cầu lông, pickleball tối đa 4 người một sân). `;
      if (!sport) sport = 'football';
    } else if (q.people && q.people > 4 && sport && sport !== 'football') {
      note = `Một sân ${C.SPORTS[sport].toLowerCase()} chơi tối đa 4 người, nhóm ${q.people} người nên đặt 2 sân. `;
    }
    const args = { date, sport, indoor: q.indoor, branch: q.branch };
    if (q.hour !== null) args.hour = q.hour;
    else if (q.period) { args.from_hour = q.period.from; args.to_hour = q.period.to; }
    const r = await tools.find_available_slots(args, ctx);
    const what = `${sport ? 'sân ' + C.SPORTS[sport].toLowerCase() : 'sân'}${q.indoor === true ? ' trong nhà' : q.indoor === false ? ' ngoài trời' : ''}${q.branch ? ' ở ' + q.branch : ''}`;
    const when = `${q.hour !== null ? q.hour + 'h ' : q.period ? 'buổi ' + q.period.name + ' ' : ''}${dayLabel(date).toLowerCase()}`;
    if (!r.courts.length) return `${note}Rất tiếc, ${when} không còn ${what} trống. Bạn thử giờ khác hoặc xem "Bảng giờ" nhé.`;
    let reply = `${note}${when.charAt(0).toUpperCase() + when.slice(1)} còn ${r.count} ${what} trống.`;
    if (faq && faq.id === 'price') {   // khách hỏi giá: nói rõ giá thường và giá cao điểm của môn đó
      const list = await Court.find({ status: 'active', ...(sport ? { sport } : {}) }).select('pricePerHour peakPrice').lean();
      if (list.length) {
        const lo = Math.min(...list.map((c) => c.pricePerHour)), hi = Math.max(...list.map((c) => c.peakPrice));
        reply = `Giá ${what}: từ ${money(lo)}/giờ, giờ cao điểm (${C.PEAK_START}h-${C.PEAK_END}h, thứ bảy, chủ nhật) tới ${money(hi)}/giờ. ` + reply;
      }
    }
    if (rainWords || sport === 'football' || q.indoor === false || sport === 'pickleball') {
      const w = await tools.get_weather({ date, branch: q.branch }).catch(() => ({ available: false }));
      if (w.available && (rainWords || w.maxRain >= 50)) {
        reply += w.maxRain >= 50 ? ` Lưu ý: khả năng mưa tới ${w.maxRain}%, nên ưu tiên sân trong nhà.` : ` Trời khá ổn, khả năng mưa chỉ khoảng ${w.maxRain}%.`;
      }
    }
    if (q.hour !== null) reply += ctx.user ? ' Bấm "Giữ chỗ" ở sân bạn thích, sân được giữ 5 phút để thanh toán.' : ' Bạn đăng nhập để giữ chỗ nhé.';
    else reply += ' Bấm "Chọn giờ" để đặt, hoặc nói giờ cụ thể (ví dụ 19h) để mình hiện nút giữ chỗ.';
    return reply;
  }

  if (faq) return faq.answer;
  ctx.understood = false;   // luật không hiểu câu này -> chế độ lai sẽ chuyển cho AI
  return 'Mình có thể giúp bạn tìm sân trống, xem thời tiết, gợi ý vợt, tìm kèo, giải đấu, huấn luyện viên và hướng dẫn dùng web. Ví dụ: "Tối mai 7h còn sân cầu lông trong nhà không?"';
}

// ================= CỔNG VÀO =================
// ASSISTANT_MODE:
//  - hybrid (mặc định): câu quen thuộc trả lời bằng luật (nhanh, không tốn lượt AI);
//    câu cần tư vấn, câu dài/phức tạp hoặc luật không hiểu thì chuyển cho AI.
//  - ai: mọi câu đều qua AI (tốn lượt; gói miễn phí Groq chỉ khoảng 2 câu mỗi phút).
//  - rules: chỉ dùng luật.
const NEEDS_AI = /tu van|nen (chon|dat|choi|mua|hoc)|so sanh|khac nhau|tai sao|vi sao|ke hoach|lich tap|phu hop (voi|cho)|giup minh (chon|len)|co nen|loi khuyen|meo|kinh nghiem|tap luyen|giai thich/;

async function chat({ message, history = [], user }) {
  const clean = String(message || '').slice(0, 500).trim();
  if (!clean) return { reply: 'Bạn muốn hỏi gì ạ?', cards: [], mode: 'rules' };

  const hist = (Array.isArray(history) ? history : [])
    .filter((h) => h && ['user', 'assistant'].includes(h.role) && typeof h.content === 'string')
    .slice(-6).map((h) => ({ role: h.role, content: h.content.slice(0, 400) }));

  const mode = ['ai', 'rules', 'hybrid'].includes(process.env.ASSISTANT_MODE) ? process.env.ASSISTANT_MODE : 'hybrid';
  const hasKey = Boolean(process.env.GROQ_API_KEY);

  let ruled = null;
  if (mode !== 'ai' || !hasKey) {
    const ctx = { user: user || null, cards: [], understood: true };
    const reply = await chatWithRules(clean, hist, ctx);
    ruled = { reply, cards: ctx.cards, mode: 'rules' };
    const complex = NEEDS_AI.test(strip(clean)) || clean.length > 140;
    if (mode === 'rules' || !hasKey || (ctx.understood && !complex)) {
      return { ...ruled, aiStatus: hasKey ? (mode === 'rules' ? 'rules-mode' : 'rules-enough') : 'no-key' };
    }
  }

  const ctx = { user: user || null, cards: [] };
  try {
    const reply = await chatWithAI(clean, hist, ctx);
    return { reply, cards: ctx.cards, mode: 'ai', aiStatus: 'ok' };
  } catch (err) {
    console.error('Trợ lý AI lỗi, dùng câu trả lời theo luật:', err.message);
    if (!ruled) {
      const c2 = { user: user || null, cards: [] };
      ruled = { reply: await chatWithRules(clean, hist, c2), cards: c2.cards, mode: 'rules' };
    }
    return { ...ruled, aiStatus: 'error: ' + err.message };
  }
}

module.exports = { chat, tools, parseDate, parseHour, parseSport, parseBudget, parsePeriod, parseBranch, parseAll };
