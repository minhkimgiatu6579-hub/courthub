// Trang chi tiết sân: vẽ lưới giờ từ API, chọn giờ, giữ chỗ.
(function () {
  const grid = document.getElementById('slotGrid');
  const { court, date, logged } = grid.dataset;
  let selected = [];   // các giờ đang chọn (liền nhau, tối đa 4)
  let slots = [];

  const bar = document.getElementById('bookBar');
  const info = document.getElementById('bookInfo');

  async function load() {
    try {
      const data = await api(`/api/courts/${court}/slots?date=${date}`);
      slots = data.slots;
      render();
      const w = data.weather;
      document.getElementById('weatherNote').innerHTML = w
        ? `<span class="badge badge-soft">Khả năng mưa tối đa ${w.maxRain}% · ${Math.round(w.tempMax)}°C</span>` +
          (!data.court.indoor && w.maxRain >= 50 ? ' <span class="small text-danger">Sân ngoài trời, trời có thể mưa.</span>' : '')
        : '';
    } catch (e) { grid.textContent = e.message; }
  }

  function render() {
    grid.innerHTML = '';
    slots.forEach((s) => {
      const d = document.createElement('div');
      d.className = 'slot slot--' + (selected.includes(s.hour) ? 'selected' : s.state);
      const label = { free: '', booked: 'Đã đặt', hold: 'Đang giữ', mine: 'Của bạn', past: 'Đã qua', closed: '' }[s.state];
      d.innerHTML = `<b>${s.hour}h</b><small>${s.state === 'free' ? Math.round(s.price / 1000) + 'k' : label}</small>` +
        (s.rain != null && s.state === 'free' ? `<small class="rain">Mưa ${s.rain}%</small>` : '');
      if (s.state === 'free') d.onclick = () => pick(s.hour);
      grid.appendChild(d);
    });
    bar.classList.toggle('d-none', !selected.length);
    if (selected.length) {
      const total = selected.reduce((sum, h) => sum + slots.find((x) => x.hour === h).price, 0);
      info.textContent = `${selected[0]}h - ${selected[selected.length - 1] + 1}h (${selected.length} giờ) · ${money(total)}`;
    }
  }

  // Chọn nhiều giờ liền nhau: bấm giờ kế bên để nối dài, bấm giờ ở đầu/cuối để bỏ bớt
  function pick(h) {
    if (!selected.length) selected = [h];
    else if (selected.includes(h)) selected = (h === selected[0] || h === selected[selected.length - 1]) ? selected.filter((x) => x !== h) : [h];
    else if (h === selected[0] - 1 && selected.length < 4) selected = [h, ...selected];
    else if (h === selected[selected.length - 1] + 1 && selected.length < 4) selected = [...selected, h];
    else selected = [h];
    render();
  }

  document.getElementById('bookBtn').onclick = async () => {
    if (logged !== '1') { location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search); return; }
    try {
      const r = await api('/api/bookings', { method: 'POST', body: { courtId: court, date, hours: selected } });
      location.href = r.checkoutUrl;
    } catch (e) {
      toast(e.message, true);
      if (e.status === 409) { selected = []; load(); }
    }
  };

  load();
  setInterval(load, 30000);   // làm mới lịch mỗi 30 giây để thấy người khác vừa đặt

  const map = document.getElementById('map');
  if (map && window.makeMap) window.makeMap(map, [{ name: map.dataset.name, lat: Number(map.dataset.lat), lng: Number(map.dataset.lng) }], 15);
})();
