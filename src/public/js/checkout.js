(function () {
  const cd = document.getElementById('cd');
  if (!cd) return;
  const end = new Date(cd.dataset.expires).getTime();
  const tick = () => {
    const left = Math.max(0, Math.floor((end - Date.now()) / 1000));
    cd.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
    if (left === 0) { clearInterval(t); location.reload(); }
  };
  const t = setInterval(tick, 1000);
  tick();

  const pay = document.getElementById('payBtn');
  pay.onclick = async () => {
    pay.disabled = true;
    try { await api(`/api/bookings/${pay.dataset.id}/pay`, { method: 'POST' }); location.reload(); }
    catch (e) { toast(e.message, true); setTimeout(() => location.reload(), 1500); }
  };
  document.getElementById('cancelBtn').onclick = async () => {
    try { await api('/api/bookings/' + pay.dataset.id + '?group=1', { method: 'DELETE' }); location.href = '/bookings/mine'; }
    catch (e) { toast(e.message, true); }
  };
})();
