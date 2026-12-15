(function () {
  document.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Bạn chắc chắn muốn hủy lượt đặt này?')) return;
    const q = b.dataset.group === '1' ? '?group=1' : '';
    try { await api('/api/bookings/' + b.dataset.cancel + q, { method: 'DELETE' }); location.reload(); }
    catch (e) { toast(e.message, true); }
  }));

  const modalEl = document.getElementById('matchModal');
  const modal = new bootstrap.Modal(modalEl);
  document.querySelectorAll('[data-match]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById('mBooking').value = b.dataset.match;
    modal.show();
  }));
  document.getElementById('mSubmit').onclick = async () => {
    try {
      await api('/api/matches', { method: 'POST', body: {
        bookingId: document.getElementById('mBooking').value,
        needed: Number(document.getElementById('mNeeded').value),
        level: document.getElementById('mLevel').value,
        note: document.getElementById('mNote').value
      } });
      location.href = '/matches';
    } catch (e) { toast(e.message, true); }
  };
})();
