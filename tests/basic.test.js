// Kiểm thử các hàm thuần (không cần database). Chạy: npm test
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/utils/time');
const { isPeak, priceFor } = require('../src/services/pricing');
const { recommend } = require('../src/services/racketService');
const { parseHour, parseSport, parseBudget, parsePeriod, parseDate } = require('../src/services/assistantService');

test('ngày hợp lệ và cộng ngày', () => {
  assert.ok(T.isValidDate('2026-12-14'));
  assert.ok(!T.isValidDate('2026-02-30'));
  assert.strictEqual(T.addDays('2026-12-31', 1), '2027-01-01');
});

test('giờ cao điểm: 17h-21h và cuối tuần', () => {
  assert.ok(isPeak('2026-12-14', 18));    // thứ hai, 18h
  assert.ok(!isPeak('2026-12-14', 10));   // thứ hai, 10h
  assert.ok(isPeak('2026-12-13', 10));    // chủ nhật
});

test('giá theo giờ', () => {
  const court = { pricePerHour: 80000, peakPrice: 120000 };
  assert.strictEqual(priceFor(court, '2026-12-14', 10), 80000);
  assert.strictEqual(priceFor(court, '2026-12-14', 19), 120000);
});

test('gợi ý vợt ưu tiên đúng trình độ và ngân sách', () => {
  const products = [
    { name: 'A', sport: 'badminton', level: 'beginner', style: 'all-round', price: 600000, stock: 2 },
    { name: 'B', sport: 'badminton', level: 'advanced', style: 'attack', price: 3000000, stock: 2 }
  ];
  const r = recommend(products, { sport: 'badminton', level: 'beginner', style: 'all-round', budget: 1000000 }, 3);
  assert.strictEqual(r[0].name, 'A');
});

test('trợ lý hiểu giờ, môn và ngân sách', () => {
  assert.strictEqual(parseHour('tối mai 7h'), 19);
  assert.strictEqual(parseHour('8h sáng mai'), 8);
  assert.strictEqual(parseSport('san cau long'), 'badminton');
  assert.strictEqual(parseBudget('duoi 2 trieu'), 2000000);
});

test('trợ lý phân biệt "tối" (buổi) với "tôi" (xưng hô)', () => {
  assert.strictEqual(parsePeriod('lịch của tôi'), null);
  assert.strictEqual(parsePeriod('tối nay còn sân không').name, 'tối');
  assert.strictEqual(parsePeriod('chuyển sang sân khác'), null);
});

test('trợ lý hiểu cuối tuần và thứ trong tuần', () => {
  const T = require('../src/utils/time');
  const sat = parseDate('cuoi tuan');
  assert.ok([6, 0].includes(T.dayOfWeek(sat)));
  assert.strictEqual(T.dayOfWeek(parseDate('thu 7 nay')), 6);
  assert.strictEqual(T.dayOfWeek(parseDate('chu nhat')), 0);
});
