// Ô chat của trợ lý. Trả lời gồm chữ + thẻ (sân, giải, HLV, vợt...).
// Nút trên thẻ do người dùng bấm mới gọi API thật; trợ lý không tự ghi dữ liệu.
(function () {
  const panel = document.getElementById('chatPanel');
  const body = document.getElementById('chatBody');
  const input = document.getElementById('chatInput');
  const history = [];

  const toggle = (open) => { panel.classList.toggle('open', open); if (open) input.focus(); };
  document.getElementById('chatFab').onclick = () => toggle(!panel.classList.contains('open'));
  document.getElementById('chatClose').onclick = () => toggle(false);

  function add(text, cls) {
    const d = document.createElement('div');
    d.className = 'msg ' + cls;
    d.textContent = text;
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  function typing() {
    const d = document.createElement('div');
    d.className = 'msg bot typing';
    d.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  async function runAction(a, btn) {
    if (a.type === 'link') { location.href = a.href; return; }
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = 'Đang xử lý...';
    try {
      if (a.type === 'book') {
        const r = await api('/api/bookings', { method: 'POST', body: { courtId: a.courtId, date: a.date, hours: [a.hour] } });
        location.href = r.checkoutUrl;
        return;
      }
      if (a.type === 'lesson') {
        await api('/api/lessons', { method: 'POST', body: { coachId: a.coachId, date: a.date, hour: a.hour, sport: a.sport, note: a.note } });
        btn.textContent = 'Đã gửi yêu cầu';
        add('Đã gửi yêu cầu cho HLV. Bạn theo dõi trạng thái ở "Lịch của tôi".', 'bot');
        return;
      }
      if (a.type === 'cancel') {
        if (!confirm('Hủy lượt đặt này?')) { btn.disabled = false; btn.textContent = old; return; }
        await api('/api/bookings/' + a.bookingId, { method: 'DELETE' });
        btn.textContent = 'Đã hủy';
        add('Đã hủy lịch thành công.', 'bot');
      }
    } catch (e) {
      btn.disabled = false;
      btn.textContent = old;
      add(e.status === 401 ? 'Bạn cần đăng nhập trước nhé.' : e.message, 'bot');
      if (e.status === 401) setTimeout(() => { location.href = '/login?next=' + encodeURIComponent(location.pathname); }, 1200);
    }
  }

  // Thẻ kết quả: ảnh (hoặc chữ cái đầu), tên, mô tả, giá, nút
  function addCards(cards) {
    if (!cards || !cards.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'chat-cards';
    cards.forEach((c) => {
      const el = document.createElement('div');
      el.className = 'chat-card';
      const thumb = document.createElement(c.href ? 'a' : 'div');
      thumb.className = 'cc-thumb';
      if (c.href) thumb.href = c.href;
      if (c.image) thumb.style.backgroundImage = c.image;
      else { thumb.classList.add('cc-initial'); thumb.textContent = c.initials || '•'; }
      const info = document.createElement('div');
      info.className = 'cc-info';
      const title = document.createElement(c.href ? 'a' : 'div');
      title.className = 'cc-title';
      if (c.href) title.href = c.href;
      title.textContent = c.title;
      const sub = document.createElement('div'); sub.className = 'cc-sub'; sub.textContent = c.sub || '';
      const meta = document.createElement('div'); meta.className = 'cc-meta'; meta.textContent = c.meta || '';
      const row = document.createElement('div'); row.className = 'cc-row';
      const price = document.createElement('span'); price.className = 'cc-price'; price.textContent = c.price || '';
      row.appendChild(price);
      if (c.action) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm ' + (c.action.type === 'cancel' ? 'btn-outline-danger' : c.action.type === 'link' ? 'btn-ghost' : 'btn-accent');
        b.textContent = c.action.label;
        b.onclick = () => runAction(c.action, b);
        row.appendChild(b);
      }
      info.append(title, sub);
      if (c.meta) info.appendChild(meta);
      info.appendChild(row);
      el.append(thumb, info);
      wrap.appendChild(el);
    });
    body.appendChild(wrap);
    body.scrollTop = body.scrollHeight;
  }

  async function send(text) {
    text = text.trim();
    if (!text) return;
    add(text, 'me');
    input.value = '';
    document.getElementById('chatChips').style.display = 'none';   // nhường chỗ cho câu trả lời
    const t = typing();
    try {
      const r = await api('/api/assistant/chat', { method: 'POST', body: { message: text, history: history.slice(-8) } });
      t.remove();
      const m = add(r.reply, 'bot');
      if (r.mode === 'ai') m.classList.add('ai');
      addCards(r.cards);
      history.push({ role: 'user', content: text }, { role: 'assistant', content: r.reply });
    } catch (e) {
      t.remove();
      add('Xin lỗi, hiện mình chưa trả lời được. Bạn thử lại sau nhé.', 'bot');
    }
  }

  document.getElementById('chatForm').addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  document.querySelectorAll('#chatChips button').forEach((b) => b.addEventListener('click', () => send(b.textContent)));
})();
