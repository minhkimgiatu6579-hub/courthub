// Cửa hàng: xem chi tiết vợt (thông số), giữ hàng, gợi ý theo câu trả lời.
(function () {
  const data = JSON.parse(document.getElementById('productData').textContent || '[]');
  const byId = Object.fromEntries(data.map((p) => [p.id, p]));
  const modal = new bootstrap.Modal(document.getElementById('productModal'));
  const $ = (id) => document.getElementById(id);
  let current = null;

  function open(id) {
    const p = byId[id];
    if (!p) return;
    current = p;
    $('pmImg').style.backgroundImage = p.photo;
    $('pmBrand').textContent = `${p.brand} · ${p.sport === 'pickleball' ? 'Pickleball' : 'Cầu lông'}`;
    $('pmName').textContent = p.name;
    $('pmPrice').textContent = money(p.price);
    $('pmDesc').textContent = p.description || '';
    const rows = [['Trình độ', p.level], ['Lối chơi', p.style], ...p.specs.map((s) => [s.label, s.value])];
    $('pmSpecs').innerHTML = '';
    rows.forEach(([k, v]) => {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = k;
      const b = document.createElement('td'); b.textContent = v;
      tr.append(a, b);
      $('pmSpecs').appendChild(tr);
    });
    $('pmStock').textContent = p.stock > 0 ? `Còn ${p.stock} cây tại kho chung` : 'Tạm hết hàng';
    $('pmReserve').disabled = p.stock <= 0;
    $('pmReserve').textContent = p.stock > 0 ? 'Giữ hàng' : 'Hết hàng';
    modal.show();
  }

  document.addEventListener('click', (e) => {
    const card = e.target.closest('[data-product]');
    if (card) open(card.dataset.product);
  });
  document.addEventListener('keydown', (e) => {
    const card = e.target.closest && e.target.closest('[data-product]');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(card.dataset.product); }
  });

  $('pmReserve').onclick = async () => {
    if ($('pmReserve').dataset.logged !== '1') { location.href = '/login?next=/shop'; return; }
    try {
      const r = await api(`/api/products/${current.id}/reserve`, { method: 'POST', body: { branchId: $('pmBranch').value } });
      current.stock = r.stock;
      toast(`Đã giữ ${r.product}. Nhận tại chi nhánh bạn chọn.`);
      modal.hide();
    } catch (e) { toast(e.message, true); }
  };

  $('qBtn').onclick = async () => {
    try {
      const list = await api('/api/rackets/recommend', { method: 'POST', body: { sport: $('qSport').value, level: $('qLevel').value, style: $('qStyle').value, budget: $('qBudget').value } });
      const box = $('recs');
      box.innerHTML = '';
      if (!list.length) { box.innerHTML = '<div class="alert alert-secondary">Chưa có vợt phù hợp, thử đổi ngân sách nhé.</div>'; return; }
      const head = document.createElement('h2'); head.className = 'h5 mb-3'; head.textContent = 'Gợi ý dành cho bạn';
      const row = document.createElement('div'); row.className = 'row g-3';
      list.forEach((p, i) => {
        const full = byId[String(p.id)] || {};
        const col = document.createElement('div'); col.className = 'col-md-4';
        col.innerHTML = `<div class="card-ui hover product-card" role="button" tabindex="0" data-product="${p.id}">
          <div class="body"><span class="badge-status st-live align-self-start">Top ${i + 1}</span>
          <div class="small text-muted mt-2"></div><h3></h3><ul class="small text-muted ps-3 mb-2"></ul>
          <span class="price"></span></div></div>`;
        col.querySelector('.small.text-muted').textContent = p.brand;
        col.querySelector('h3').textContent = p.name;
        col.querySelector('.price').textContent = money(p.price);
        (p.reasons || []).forEach((r) => { const li = document.createElement('li'); li.textContent = r; col.querySelector('ul').appendChild(li); });
        if (!full.id) col.querySelector('[data-product]').removeAttribute('data-product');
        row.appendChild(col);
      });
      box.append(head, row);
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { toast(e.message, true); }
  };
})();
