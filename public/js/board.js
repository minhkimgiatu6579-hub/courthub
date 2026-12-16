// Bảng tổng quan theo giờ: hàng là sân, cột là giờ.
(function () {
  const table = document.getElementById('board');
  const el = { date: bDate, branch: bBranch, sport: bSport, count: bCount };

  async function load() {
    const q = new URLSearchParams({ date: el.date.value });
    if (el.branch.value) q.set('branch', el.branch.value);
    if (el.sport.value) q.set('sport', el.sport.value);
    table.innerHTML = '<tr><td class="p-3">Đang tải...</td></tr>';
    try {
      const d = await api('/api/availability?' + q);
      let html = '<thead><tr><th class="court-name">Sân</th>' + d.hours.map((h) => `<th>${h}h</th>`).join('') + '</tr></thead><tbody>';
      let freeTotal = 0;
      d.rows.forEach((r) => {
        html += `<tr><td class="court-name"><b>${esc(r.name)}</b><div class="text-muted" style="font-size:.7rem">${esc(r.branch)} · ${r.indoor ? 'trong nhà' : 'ngoài trời'}</div></td>`;
        r.cells.forEach((c) => {
          if (c.state === 'free') {
            freeTotal++;
            html += `<td><a class="free" href="/courts/${encodeURIComponent(r.id)}?date=${encodeURIComponent(d.date)}" title="${esc(r.name)} ${c.hour}h">${Math.round(c.price / 1000)}</a></td>`;
          } else html += `<td><span class="${esc(c.state)}"></span></td>`;
        });
        html += '</tr>';
      });
      table.innerHTML = html + '</tbody>';
      el.count.textContent = `${d.rows.length} sân · ${freeTotal} khung giờ trống`;
    } catch (e) { table.innerHTML = `<tr><td class="p-3 text-danger">${esc(e.message)}</td></tr>`; }
  }
  [el.date, el.branch, el.sport].forEach((x) => x.addEventListener('change', load));
  load();
})();
