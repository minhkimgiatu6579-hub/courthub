document.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
  if (!confirm('Hủy lượt đặt này?')) return;
  try { await api('/api/bookings/' + b.dataset.cancel, { method: 'DELETE' }); location.reload(); }
  catch (e) { toast(e.message, true); }
}));
