// Tạo dữ liệu mẫu: 3 chi nhánh, 24 sân, tài khoản mẫu, lượt đặt, kèo, vợt.
// Chạy: npm run seed   (chạy lại được bất cứ lúc nào, sẽ xóa dữ liệu cũ)
require('dotenv').config();
// Mật khẩu admin: đặt ADMIN_PASSWORD trong .env khi web đã lên mạng; không có thì dùng admin123 (chỉ để dev).
const ADMIN_PW = process.env.ADMIN_PASSWORD || 'admin123';
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Branch, Court, User, Booking, Match, Product, Reservation, Tournament, TeamRegistration, Coach, CoachSession, EmailLog } = require('../src/models');
const { slugify } = require('../src/services/tournamentService');
const T = require('../src/utils/time');
const { priceFor } = require('../src/services/pricing');

// Bộ số ngẫu nhiên có hạt giống: chạy lại luôn ra cùng một dữ liệu
let s = 20261214;
const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const BRANCHES = [
  { name: 'CourtHub Quận 1', address: '25 Nguyễn Huệ, Quận 1, TP.HCM', phone: '028 3822 0001', lat: 10.7745, lng: 106.7035 },
  { name: 'CourtHub Quận 7', address: '120 Nguyễn Thị Thập, Quận 7, TP.HCM', phone: '028 3822 0002', lat: 10.7370, lng: 106.7220 },
  { name: 'CourtHub Thủ Đức', address: '88 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', phone: '028 3822 0003', lat: 10.8510, lng: 106.7580 }
];
// [cầu lông, pickleball, bóng đá mini] của từng chi nhánh
const LAYOUT = [[6, 2, 0], [3, 2, 3], [3, 2, 3]];
const SPORT = {
  badminton:  { label: 'Cầu lông', price: 80000, peak: 120000 },
  pickleball: { label: 'Pickleball', price: 100000, peak: 150000 },
  football:   { label: 'Sân bóng đá mini', price: 300000, peak: 450000 }
};

// [tên, hãng, môn, trình độ, lối chơi, giá, trọng lượng (g), thông số]
const BD = (w, bal, flex, tension, frame) => [['Trọng lượng', w], ['Điểm cân bằng', bal], ['Độ cứng thân', flex], ['Sức căng tối đa', tension], ['Chất liệu khung', frame]];
const PB = (w, core, face, grip) => [['Trọng lượng', w], ['Lõi', core], ['Mặt vợt', face], ['Cán cầm', grip]];
const PRODUCTS = [
  ['Yonex Astrox 99 Pro', 'Yonex', 'badminton', 'advanced', 'attack', 4290000, 83, BD('4U (83g)', 'Nặng đầu', 'Cứng', '28 lbs', 'Graphite + Namd')],
  ['Yonex Astrox 77 Pro', 'Yonex', 'badminton', 'advanced', 'attack', 3250000, 83, BD('4U (83g)', 'Nặng đầu', 'Trung bình cứng', '28 lbs', 'Graphite + Namd')],
  ['Yonex Nanoflare 800 Pro', 'Yonex', 'badminton', 'advanced', 'control', 3990000, 83, BD('4U (83g)', 'Nhẹ đầu', 'Cứng', '28 lbs', 'Graphite + Torayca M40X')],
  ['Yonex Arcsaber 11 Play', 'Yonex', 'badminton', 'intermediate', 'control', 2150000, 83, BD('4U (83g)', 'Cân bằng', 'Trung bình', '27 lbs', 'Graphite')],
  ['Yonex Nanoflare 270 Speed', 'Yonex', 'badminton', 'intermediate', 'all-round', 2850000, 83, BD('4U (83g)', 'Nhẹ đầu', 'Trung bình', '27 lbs', 'Graphite')],
  ['Yonex Muscle Power 2', 'Yonex', 'badminton', 'beginner', 'all-round', 590000, 88, BD('3U (88g)', 'Cân bằng', 'Dẻo', '24 lbs', 'Nhôm + thép')],
  ['Li-Ning Axforce 80', 'Li-Ning', 'badminton', 'advanced', 'attack', 2650000, 84, BD('4U (84g)', 'Nặng đầu', 'Cứng', '30 lbs', 'Carbon fiber')],
  ['Li-Ning Windstorm 72', 'Li-Ning', 'badminton', 'intermediate', 'all-round', 1850000, 72, BD('6U (72g)', 'Cân bằng', 'Trung bình', '30 lbs', 'Carbon siêu nhẹ')],
  ['Li-Ning Halbertec 8000', 'Li-Ning', 'badminton', 'advanced', 'control', 3450000, 83, BD('4U (83g)', 'Cân bằng', 'Trung bình cứng', '30 lbs', 'Carbon fiber')],
  ['Li-Ning Calibar 100', 'Li-Ning', 'badminton', 'beginner', 'control', 650000, 85, BD('4U (85g)', 'Nhẹ đầu', 'Dẻo', '24 lbs', 'Hợp kim nhôm')],
  ['Victor Thruster K 9900', 'Victor', 'badminton', 'advanced', 'attack', 3100000, 85, BD('3U (85g)', 'Nặng đầu', 'Cứng', '30 lbs', 'High Resilience Modulus Graphite')],
  ['Victor Auraspeed 90K II', 'Victor', 'badminton', 'advanced', 'all-round', 3350000, 83, BD('4U (83g)', 'Cân bằng', 'Cứng', '31 lbs', 'Graphite + Nano Fortify')],
  ['Victor Auraspeed 30H', 'Victor', 'badminton', 'intermediate', 'all-round', 1650000, 82, BD('4U (82g)', 'Nặng đầu nhẹ', 'Trung bình', '28 lbs', 'Graphite')],
  ['Victor Thruster Light Fighter', 'Victor', 'badminton', 'beginner', 'all-round', 790000, 85, BD('4U (85g)', 'Cân bằng', 'Dẻo', '24 lbs', 'Graphite + nhôm')],
  ['Mizuno Fortius 10 Power', 'Mizuno', 'badminton', 'advanced', 'attack', 3650000, 83, BD('4U (83g)', 'Nặng đầu', 'Cứng', '30 lbs', 'Hot Melt Graphite')],
  ['Mizuno Altius 03 Feel', 'Mizuno', 'badminton', 'intermediate', 'control', 1950000, 80, BD('5U (80g)', 'Nhẹ đầu', 'Trung bình', '28 lbs', 'Graphite')],
  ['Selkirk Vanguard Power Air', 'Selkirk', 'pickleball', 'advanced', 'attack', 5200000, 224, PB('224g', 'Polymer 16mm', 'Carbon thô (tạo xoáy)', '13,3cm')],
  ['Selkirk Amped Epic', 'Selkirk', 'pickleball', 'intermediate', 'all-round', 3200000, 230, PB('230g', 'Polypropylene 13mm', 'Sợi thủy tinh', '13,3cm')],
  ['Joola Ben Johns Hyperion', 'Joola', 'pickleball', 'advanced', 'attack', 4100000, 235, PB('235g', 'Polymer 16mm', 'Carbon Charged', '13,6cm')],
  ['Joola Essentials', 'Joola', 'pickleball', 'beginner', 'all-round', 990000, 230, PB('230g', 'Polypropylene 12mm', 'Sợi thủy tinh', '13,3cm')],
  ['Paddletek Bantam EX-L', 'Paddletek', 'pickleball', 'beginner', 'control', 1950000, 225, PB('225g', 'Polymer 12,7mm', 'Sợi thủy tinh', '11,4cm')],
  ['Paddletek Tempest Wave Pro', 'Paddletek', 'pickleball', 'intermediate', 'control', 3450000, 218, PB('218g', 'Polymer 12,7mm', 'Graphite mịn', '11,4cm')],
  ['Onix Z5 Graphite', 'Onix', 'pickleball', 'beginner', 'all-round', 1250000, 230, PB('230g', 'Nomex 15mm', 'Graphite', '11,7cm')],
  ['Onix Evoke Premier', 'Onix', 'pickleball', 'intermediate', 'attack', 2750000, 228, PB('228g', 'Polymer 16mm', 'Graphite', '13,3cm')]
];

const NAMES = ['Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Thu Hà', 'Phạm Đức Huy', 'Võ Ngọc Lan', 'Đặng Gia Khang', 'Bùi Thanh Tùng', 'Hoàng Mỹ Linh', 'Phan Anh Tuấn', 'Vũ Khánh Vy', 'Đỗ Hải Nam', 'Ngô Bảo Châu', 'Dương Quang Minh', 'Lý Thảo Nhi', 'Trịnh Văn Long', 'Mai Phương Thảo', 'Hồ Đức Thịnh', 'Cao Ngọc Ánh', 'Đinh Tuấn Kiệt', 'Tạ Hồng Nhung', 'Lâm Gia Bảo', 'Châu Minh Khôi'];

async function main() {
  if (!process.env.MONGO_URI) throw new Error('Thiếu MONGO_URI trong file .env');
  await mongoose.connect(process.env.MONGO_URI);
  for (const m of [Branch, Court, User, Booking, Match, Product, Reservation, Tournament, TeamRegistration, Coach, CoachSession, EmailLog]) await m.deleteMany({});
  for (const m of [Booking, Match, Court, User, Tournament, TeamRegistration, Coach, CoachSession]) await m.syncIndexes();
  await mongoose.connection.collection('sessions').deleteMany({}).catch(() => {});

  const branches = await Branch.insertMany(BRANCHES);
  const courts = [];
  branches.forEach((b, bi) => {
    ['badminton', 'pickleball', 'football'].forEach((sport, si) => {
      const n = LAYOUT[bi][si];
      for (let i = 1; i <= n; i++) {
        // cầu lông: trong nhà hết; pickleball: nửa trong nhà (sân đầu của mỗi chi nhánh); bóng đá: ngoài trời
        const indoor = sport === 'badminton' ? true : sport === 'pickleball' ? i === 1 : false;
        const code = `${'ABC'[bi]}${si + 1}-${i}`;
        courts.push({
          name: `${SPORT[sport].label} ${code}`, branch: b._id, sport, indoor,
          pricePerHour: SPORT[sport].price, peakPrice: SPORT[sport].peak,
          image: `/images/${sport}.svg`, openHour: sport === 'football' ? 8 : 6, closeHour: sport === 'football' ? 23 : 22
        });
      }
    });
  });
  const courtDocs = await Court.insertMany(courts);

  const hash = (p) => bcrypt.hashSync(p, 10);
  const admin = await User.create({ name: 'Quản trị CourtHub', email: 'admin@courthub.vn', passwordHash: hash(ADMIN_PW), role: 'admin' });
  const demo = await User.create({ name: 'Khách Demo', email: 'user@courthub.vn', passwordHash: hash('user123'), phone: '0900000000', level: 'intermediate' });
  const users = [demo];
  for (let i = 0; i < NAMES.length; i++) {
    users.push(await User.create({ name: NAMES[i], email: `demo${String(i + 1).padStart(2, '0')}@courthub.vn`, passwordHash: hash('demo123'), level: pick(['beginner', 'intermediate', 'advanced']) }));
  }

  // Lượt đặt mẫu: từ 13 ngày trước đến 6 ngày tới, tập trung giờ tối và cuối tuần
  const today = T.nowVN().date;
  const bookings = [];
  for (let d = -13; d <= 6; d++) {
    const date = T.addDays(today, d);
    const weekend = [0, 6].includes(T.dayOfWeek(date));
    const used = new Set();
    for (const c of courtDocs) {
      for (let h = c.openHour; h < c.closeHour; h++) {
        const peak = h >= 17 && h < 21;
        const p = (peak ? 0.42 : h >= 6 && h < 9 ? 0.16 : 0.07) * (weekend ? 1.45 : 1) * (d > 0 ? 0.6 : 1);
        if (rnd() > p || used.has(`${c._id}_${h}`)) continue;
        used.add(`${c._id}_${h}`);
        if (T.isPast(date, h) === false && d === 0 && h <= T.nowVN().hour) continue;
        const code = 'CH' + Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rnd() * 31)]).join('');
        bookings.push({
          code, court: c._id, user: pick(users)._id, date, startHour: h, price: priceFor(c, date, h),
          status: 'confirmed', isActive: true, paidAt: new Date(`${date}T${T.pad(Math.max(h - 3, 0))}:00:00+07:00`)
        });
      }
    }
  }
  const created = await Booking.insertMany(bookings, { ordered: false });

  // Kèo ghép: lấy vài lượt đặt sắp tới của cầu lông và pickleball
  const sportOf = new Map(courtDocs.map((c) => [String(c._id), c.sport]));
  const upcoming = created.filter((b) => b.date > today && sportOf.get(String(b.court)) !== 'football').slice(0, 40);
  const notes = ['Chơi vui vẻ, chia đều tiền sân', 'Cần thêm người đánh đôi', 'Ai trình tương đương vào nhé', 'Mới chơi, giao lưu là chính', 'Tối nay đánh vui, ai rảnh vào'];
  for (let i = 0; i < Math.min(6, upcoming.length); i++) {
    const b = upcoming[i * 3 % upcoming.length];
    await Match.create({
      booking: b._id, host: b.user, court: b.court, date: b.date, startHour: b.startHour, sport: sportOf.get(String(b.court)),
      level: pick(['beginner', 'intermediate', 'advanced']), needed: 2 + (i % 3), note: notes[i % notes.length]
    }).catch(() => {});
  }

  await Product.insertMany(PRODUCTS.map(([name, brand, sport, level, style, price, weight, specs], i) => ({
    name, brand, sport, level, style, price, weight, stock: 2 + (i % 5), slug: slugify(name),
    image: sport === 'pickleball' ? '/images/paddle.svg' : '/images/racket.svg',
    specs: specs.map(([label, value]) => ({ label, value })),
    description: `Dành cho người chơi ${{ beginner: 'mới chơi', intermediate: 'trình trung bình', advanced: 'trình khá' }[level]}, lối chơi ${{ attack: 'tấn công', control: 'kiểm soát', 'all-round': 'cân bằng' }[style]}.`
  })));

  // Giải đấu: 1 đang diễn ra, 3 sắp tới (1 nổi bật), 1 đã kết thúc
  const [q1, q7, td] = branches;
  const TOURS = [
    { name: 'CourtHub Badminton Open Mùa Đông 2026', sport: 'badminton', branch: q1, featured: true, internal: false, start: 12, end: 13, deadline: 9, format: 'Đôi nam nữ · vòng bảng rồi loại trực tiếp', level: 'open', teamSize: 2, maxTeams: 32, fee: 300000, prize: 'Tổng giải thưởng 20.000.000đ',
      description: 'Giải mở rộng lớn nhất mùa đông tại CourtHub Quận 1. 32 cặp đôi, thi đấu 2 ngày cuối tuần, có trọng tài và livestream các trận chung kết.' },
    { name: 'Giải nội bộ Pickleball Tháng 12', sport: 'pickleball', branch: q7, internal: true, start: 6, end: 6, deadline: 4, format: 'Đôi · đấu vòng tròn', level: 'beginner', teamSize: 2, maxTeams: 12, fee: 100000, prize: 'Cúp và vợt Joola cho đội vô địch',
      description: 'Sân chơi dành cho hội viên mới chơi pickleball. Không áp lực, giao lưu là chính, mỗi đội đánh ít nhất 5 trận.' },
    { name: 'Cúp Bóng Đá Mini Thủ Đức', sport: 'football', branch: td, internal: false, start: 20, end: 27, deadline: 14, format: 'Sân 5 người · vòng bảng', level: 'open', teamSize: 7, maxTeams: 8, fee: 1500000, prize: '10.000.000đ và cúp vô địch',
      description: 'Tám đội tranh tài trên sân cỏ nhân tạo ngoài trời. Thi đấu tối thứ bảy và chủ nhật, có bảng xếp hạng cập nhật mỗi tuần.' },
    { name: 'Giải nội bộ Cầu Lông Hội Viên', sport: 'badminton', branch: td, internal: true, start: -1, end: 1, deadline: -4, format: 'Đơn nam · đơn nữ', level: 'intermediate', teamSize: 1, maxTeams: 24, fee: 50000, prize: 'Huy chương và voucher sân',
      description: 'Giải thường niên dành cho hội viên trình trung bình, thi đấu buổi tối trong 3 ngày.' },
    { name: 'Pickleball Doubles Cup Tháng 11', sport: 'pickleball', branch: q1, internal: false, start: -24, end: -23, deadline: -28, format: 'Đôi nam · loại trực tiếp', level: 'advanced', teamSize: 2, maxTeams: 16, fee: 250000, prize: '8.000.000đ',
      description: 'Giải đôi nam trình khá, đã kết thúc với 16 cặp tham dự.' }
  ];
  const tourDocs = [];
  for (const t of TOURS) {
    tourDocs.push(await Tournament.create({
      name: t.name, slug: slugify(t.name), sport: t.sport, branch: t.branch._id, internal: t.internal, featured: !!t.featured,
      startDate: T.addDays(today, t.start), endDate: T.addDays(today, t.end), regDeadline: T.addDays(today, t.deadline),
      format: t.format, level: t.level, teamSize: t.teamSize, maxTeams: t.maxTeams, fee: t.fee, prize: t.prize,
      description: t.description, image: `/images/${t.sport}.svg`
    }));
  }
  // Đội mẫu: đăng ký qua đúng logic tăng teamsCount
  const TEAM_NAMES = ['Smash Brothers', 'Cầu Bay Xa', 'Lông Vũ Team', 'Net Kings', 'Gió Mùa Đông', 'Đôi Bạn Cùng Tiến', 'Phố Cầu Lông', 'Tia Chớp', 'Dink Masters', 'Pickle Rick', 'FC Sài Gòn Nhỏ', 'Thủ Đức United', 'Kèo Thơm', 'Ba Ngày Một Trận'];
  let ti = 0, regCount = 0;
  for (const [idx, n] of [[0, 18], [1, 7], [2, 5], [3, 14], [4, 16]]) {
    const t = tourDocs[idx];
    for (let k = 0; k < n && k < users.length - 1; k++) {
      const u = users[k + 1];
      const team = `${TEAM_NAMES[ti++ % TEAM_NAMES.length]} ${k + 1}`;
      await TeamRegistration.create({ tournament: t._id, user: u._id, teamName: team, teamKey: team.toLowerCase(), members: Array.from({ length: t.teamSize }, (_, m) => m === 0 ? u.name : `Thành viên ${m + 1}`) });
      regCount++;
    }
    await Tournament.updateOne({ _id: t._id }, { $set: { teamsCount: Math.min(n, users.length - 1) } });
  }

  // Huấn luyện viên: 8 đã duyệt + 1 hồ sơ chờ duyệt
  const COACHES = [
    ['Trần Minh Khoa', ['badminton'], 0, ['beginner', 'intermediate'], 250000, 6, 'Cựu vận động viên đội tuyển trẻ TP.HCM. Chú trọng kỹ thuật cầm vợt và bộ chân chuẩn ngay từ đầu.', 'Chứng chỉ HLV cầu lông cấp cơ sở'],
    ['Nguyễn Thu Trang', ['badminton'], 1, ['intermediate', 'advanced'], 350000, 9, 'Chuyên đánh đôi nam nữ, giáo án chiến thuật và di chuyển cặp.', 'HLV cầu lông quốc gia hạng C'],
    ['Lê Hoàng Phúc', ['pickleball'], 1, ['beginner', 'intermediate'], 300000, 3, 'Giúp người mới làm quen pickleball trong 4 buổi: luật, dink, serve và vị trí đứng.', 'PPR Certified Coach'],
    ['Phạm Quang Huy', ['football'], 2, ['beginner', 'intermediate', 'advanced'], 400000, 8, 'Huấn luyện đội bóng phong trào: chiến thuật sân 5, thể lực và phối hợp nhóm.', 'Bằng HLV bóng đá C-AFC'],
    ['Võ Ngọc Hân', ['badminton', 'pickleball'], 0, ['beginner'], 220000, 4, 'Kiên nhẫn với người mới, dạy cả trẻ em từ 8 tuổi.', 'Chứng chỉ sư phạm thể dục thể thao'],
    ['Đỗ Thành Nam', ['pickleball'], 0, ['intermediate', 'advanced'], 450000, 5, 'Từng vô địch giải đôi nam khu vực phía Nam. Tập trung chiến thuật kitchen và third shot drop.', 'IPTPA Level 2'],
    ['Bùi Gia Bảo', ['football'], 1, ['beginner', 'intermediate'], 300000, 4, 'Lớp kỹ năng cá nhân: dẫn bóng, sút và chuyền cho người đi làm.', 'Bằng HLV bóng đá D'],
    ['Hồ Mỹ Duyên', ['badminton'], 2, ['advanced'], 500000, 12, 'Luyện thi đấu chuyên sâu: đập cầu, phòng thủ và đọc trận.', 'HLV cầu lông quốc gia hạng B']
  ];
  const hashC = hash('coach123');
  const coachDocs = [];
  for (let i = 0; i < COACHES.length; i++) {
    const [name, sports, bi, levels, price, years, bio, cert] = COACHES[i];
    const u = await User.create({ name, email: `coach${String(i + 1).padStart(2, '0')}@courthub.vn`, passwordHash: hashC, phone: `09${String(10000000 + i * 1234567).slice(0, 8)}` });
    coachDocs.push(await Coach.create({ user: u._id, name, phone: u.phone, sports, branch: branches[bi]._id, levels, pricePerHour: price, experienceYears: years, bio, certificates: cert, status: 'approved' }));
  }
  const pendingUser = users[5];
  await Coach.create({ user: pendingUser._id, name: pendingUser.name, phone: '0912345678', sports: ['pickleball'], branch: branches[2]._id, levels: ['beginner'], pricePerHour: 200000, experienceYears: 2, bio: 'Muốn chia sẻ đam mê pickleball với người mới.', status: 'pending' });

  // Vài buổi học mẫu
  let lessonCount = 0;
  for (let i = 0; i < 14; i++) {
    const c = coachDocs[i % coachDocs.length];
    const date = T.addDays(today, 1 + (i % 6));
    await CoachSession.create({ coach: c._id, student: users[(i % (users.length - 2)) + 1]._id, sport: c.sports[0], date, startHour: 17 + (i % 4), price: c.pricePerHour, status: i % 3 === 0 ? 'requested' : 'accepted' }).then(() => lessonCount++).catch(() => {});
  }
  await CoachSession.create({ coach: coachDocs[0]._id, student: demo._id, sport: 'badminton', date: T.addDays(today, 2), startHour: 9, price: coachDocs[0].pricePerHour, status: 'accepted', note: 'Muốn sửa cách cầm vợt' }).catch(() => {});

  console.log(`Seed xong: ${branches.length} chi nhánh, ${courtDocs.length} sân, ${created.length} lượt đặt, ${await Match.countDocuments()} kèo, ${PRODUCTS.length} vợt, ${tourDocs.length} giải (${regCount} đội), ${COACHES.length} HLV, ${lessonCount} buổi học, ${users.length + COACHES.length + 1} tài khoản`);
  console.log('Admin: admin@courthub.vn / ' + (process.env.ADMIN_PASSWORD ? '(mật khẩu trong .env)' : 'admin123') + '  |  Khách: user@courthub.vn / user123  |  HLV: coach01@courthub.vn / coach123');
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
