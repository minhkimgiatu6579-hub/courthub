(function () {
  document.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await api(`/api/matches/${b.dataset.join}/join`, { method: 'POST' }); toast('Đã tham gia kèo!'); setTimeout(() => location.reload(), 700); }
    catch (e) {
      toast(e.message, true);
      if (e.status === 401) location.href = '/login?next=/matches'; else setTimeout(() => location.reload(), 1500);
    }
  }));
})();
