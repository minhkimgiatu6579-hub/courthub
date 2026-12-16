// Dashboard: dữ liệu do MongoDB aggregation tính sẵn, ở đây chỉ vẽ biểu đồ.
(function () {
  const charts = {};
  const SPORT = { badminton: 'Cầu lông', pickleball: 'Pickleball', football: 'Bóng đá mini' };
  const colors = () => {
    const s = getComputedStyle(document.documentElement);
    return { primary: s.getPropertyValue('--leaf').trim(), accent: s.getPropertyValue('--accent').trim(), amber: s.getPropertyValue('--amber').trim(), ink: s.getPropertyValue('--ink').trim(), line: s.getPropertyValue('--line').trim() };
  };
  let last = null;

  function draw(id, config) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), config);
  }

  function render(d) {
    const c = colors();
    Chart.defaults.color = c.ink;
    Chart.defaults.font.family = "'Nunito', system-ui, sans-serif";
    Chart.defaults.borderColor = c.line;
    document.getElementById('kBookings').textContent = d.totals.bookings.toLocaleString('vi-VN');
    document.getElementById('kRevenue').textContent = money(d.totals.revenue);
    document.getElementById('kOcc').textContent = (d.totals.occupancy * 100).toFixed(1) + '%';
    document.getElementById('kCourts').textContent = d.totals.courts;

    const maxH = Math.max(...d.byHour.map((h) => h.count));
    draw('cHour', { type: 'bar', data: { labels: d.byHour.map((h) => h.hour + 'h'), datasets: [{ label: 'Lượt đặt', data: d.byHour.map((h) => h.count),
      backgroundColor: d.byHour.map((h) => (h.count === maxH ? c.accent : c.primary)) }] }, options: { plugins: { legend: { display: false } } } });
    draw('cSport', { type: 'doughnut', data: { labels: d.bySport.map((s) => SPORT[s.sport]), datasets: [{ data: d.bySport.map((s) => s.revenue), backgroundColor: [c.accent, c.primary, c.amber], borderColor: 'transparent' }] } });
    draw('cDay', { type: 'line', data: { labels: d.byDay.map((x) => x.date.slice(8) + '/' + x.date.slice(5, 7)), datasets: [{ label: 'Doanh thu', data: d.byDay.map((x) => x.revenue), borderColor: c.primary, backgroundColor: c.primary + '33', fill: true, tension: .3 }] }, options: { plugins: { legend: { display: false } } } });
    draw('cBranch', { type: 'bar', data: { labels: d.byBranch.map((b) => b.name.replace('CourtHub ', '')), datasets: [{ label: 'Doanh thu', data: d.byBranch.map((b) => b.revenue), backgroundColor: c.primary }] }, options: { plugins: { legend: { display: false } } } });
    document.getElementById('topCourts').innerHTML = d.topCourts.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.name)}</td><td class="text-end">${t.count} lượt</td><td class="text-end">${money(t.revenue)}</td></tr>`).join('');
  }

  async function load() {
    last = await api('/api/admin/stats?days=' + document.getElementById('days').value);
    render(last);
  }
  document.getElementById('days').addEventListener('change', load);
  window.onThemeChange = () => last && render(last);
  load().catch((e) => toast(e.message, true));
})();
