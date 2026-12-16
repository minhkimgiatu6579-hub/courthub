// Hàm dùng chung: gọi API, thông báo, đổi giao diện sáng/tối.
window.api = async function (url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* không có nội dung */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || 'Có lỗi xảy ra');
    err.status = res.status;
    throw err;
  }
  return data;
};

window.toast = function (msg, isError) {
  const el = document.createElement('div');
  el.className = 'toast-msg' + (isError ? ' err' : '');
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 4000);
};

// Thoát ký tự HTML: mọi chữ lấy từ dữ liệu (tên sân, chi nhánh...) phải qua hàm này trước khi ghép vào innerHTML.
window.esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

window.money = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

document.getElementById('themeBtn').addEventListener('click', () => {
  const html = document.documentElement;
  const next = html.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-bs-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) { /* bỏ qua */ }
  if (window.onThemeChange) window.onThemeChange();
});

// Hiện dần các khối .reveal khi cuộn tới
(function () {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }), { threshold: 0.12 });
  els.forEach((e) => io.observe(e));
})();

// Thanh menu trong suốt trên trang chủ: có nền khi cuộn xuống; nút lên đầu trang
(function () {
  const bar = document.getElementById('topbar');
  const top = document.getElementById('toTop');
  const onScroll = () => {
    if (bar && bar.classList.contains('overlay')) bar.classList.toggle('scrolled', window.scrollY > 40);
    if (top) top.classList.toggle('show', window.scrollY > 600);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (top) top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  document.querySelectorAll('[data-open-chat]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); document.getElementById('chatPanel').classList.add('open'); }));
})();

// Bản đồ các chi nhánh ở chân trang
window.makeMap = function (el, points, zoom) {
  if (!el || !window.L || !points.length) return null;
  const m = L.map(el, { scrollWheelZoom: false, attributionControl: true });
  // OpenStreetMap không cần khóa; trình duyệt gửi kèm nguồn trang (Referer) nên không bị chặn
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(m);
  const markers = points.filter((p) => p.lat && p.lng).map((p) => L.marker([p.lat, p.lng]).addTo(m).bindPopup(() => { const s = document.createElement('span'); s.textContent = p.name; return s; }));
  if (markers.length === 1 || zoom) m.setView([points[0].lat, points[0].lng], zoom || 15);
  else m.fitBounds(L.featureGroup(markers).getBounds().pad(0.25));
  return m;
};
(function () {
  const el = document.getElementById('footMap');
  if (!el) return;
  try { window.makeMap(el, JSON.parse(el.dataset.branches || '[]')); } catch (e) { /* bản đồ không bắt buộc */ }
})();

// Form lọc tự gửi khi đổi lựa chọn (thay cho onchange trong HTML)
document.querySelectorAll('form[data-autosubmit]').forEach((f) => f.addEventListener('change', () => f.submit()));

// Hỏi xác nhận trước khi gửi các form quan trọng (hủy...)
document.querySelectorAll('form[data-confirm]').forEach((f) => f.addEventListener('submit', (e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); }));
