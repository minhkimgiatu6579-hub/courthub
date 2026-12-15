// Ảnh thật từ Unsplash (giấy phép Unsplash: dùng miễn phí, không bắt buộc ghi nguồn).
// Thứ tự lớp ảnh: ảnh bạn tự thêm trong public/images/photos (nếu có) > ảnh Unsplash > hình minh họa dự phòng.
const U = (id, w = 1400) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=72`;

const PHOTOS = {
  badminton: ['1626224583764-f87db24ac4ea', '1722087642932-9b070e9a066e', '1782892937143-2dc93cb5cd63', '1761286753703-570ed91dd90e', '1599391398131-cd12dfc6c24e', '1626721105368-a69248e93b32'],
  pickleball: ['1659318006095-4d44845f3a1b', '1711996151738-657bd95b7cdb', '1693142518820-78d7a05f1546', '1779209219080-2aa0a5c9df29'],
  football: ['1517747614396-d21a78b850e8', '1710788901525-c481abf1487c', '1780255440268-294ac67d0d9a', '1763775594018-4a84eeadd83d', '1763775468707-573c7cd6b0da']
};
const TOURNAMENT = { badminton: '1626224583764-f87db24ac4ea', pickleball: '1659318006095-4d44845f3a1b', football: '1780255440268-294ac67d0d9a' };
const PRODUCT = {
  badminton: ['1708312604109-16c0be9326cd', '1775720724581-6e6ba7eb395f', '1773790786855-f279a5239d97', '1776923563156-78ed1e0121a1'],
  pickleball: ['1693142518820-78d7a05f1546', '1779209219080-2aa0a5c9df29', '1659318006095-4d44845f3a1b']
};

// Chọn ảnh cố định theo tên (cùng một sân luôn ra cùng một ảnh)
const pick = (list, key) => {
  let h = 0;
  for (const ch of String(key || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
};

const fs = require('fs');
const path = require('path');
// Chỉ dùng ảnh tự thêm nếu file có thật (kiểm tra một lần, lưu lại) để tránh lỗi 404 thừa
const seen = new Map();
const local = (rel) => {
  if (!seen.has(rel)) seen.set(rel, fs.existsSync(path.join(__dirname, '..', '..', 'public', rel)));
  return seen.get(rel) ? rel : null;
};
const layers = (...urls) => urls.filter(Boolean).map((u) => `url(${u})`).join(', ');

module.exports = {
  court: (c) => layers(local(`/images/photos/${c.sport}.jpg`), U(pick(PHOTOS[c.sport], c.name || c.sport), 900), c.image || `/images/${c.sport}.svg`),
  category: (sport) => layers(local(`/images/photos/${sport}.jpg`), U(PHOTOS[sport][0], 1100), `/images/${sport}.svg`),
  tournament: (t) => layers(local(`/images/photos/tournament-${t.sport}.jpg`), U(TOURNAMENT[t.sport], 1800), `/images/${t.sport}.svg`),
  hero: () => layers(local('/images/photos/hero.jpg'), U(PHOTOS.badminton[1], 1900), '/images/hero.svg'),
  product: (p) => layers(local(`/images/products/${p.slug}.jpg`), U(pick(PRODUCT[p.sport] || PRODUCT.badminton, p.slug), 800), p.image),
  gallery: () => [U(PHOTOS.badminton[2], 1000), U(PHOTOS.pickleball[1], 900), U(PHOTOS.football[0], 900), U(PHOTOS.badminton[4], 900)]
};
