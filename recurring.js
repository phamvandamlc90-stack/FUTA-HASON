(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  const render = () => '<section id="recurringPanel" class="exec-panel"><div class="exec-content"><h3>Lịch giao việc hàng tháng</h3><p>Để tạo lịch, chọn Lặp lại công việc hàng tháng trong biểu mẫu giao việc mới.</p><div id="recurringList" role="status">Đang tải lịch...</div></div></section>';
  async function load() {
    const host = document.getElementById('recurringList');
    if (!host) return;
    try {
      const rows = await S.listRecurring();
      if (!host.isConnected) return;
      host.innerHTML = rows.map(r => `<article class="exec-item"><strong>${UI.esc(r.title)}</strong>
        <p>Ngày ${r.day} hàng tháng · Nhắc trước ${r.lead} ngày</p>
        <small>Kỳ tiếp theo ${UI.esc(r.nextDue)} · ${r.active ? 'Đang chạy' : 'Tạm dừng'}</small>
        <button type="button" class="btn btn-secondary" data-rec-id="${UI.esc(r.id)}" data-rec-active="${r.active ? 'false' : 'true'}">${r.active ? 'Tạm dừng' : 'Tiếp tục'}</button></article>`).join('') || '<p>Bạn chưa tạo lịch định kỳ.</p>';
    } catch (err) {
      host.textContent = err.code === 'PGRST202' ? 'Hãy chạy recurring_tasks.sql trên Supabase.' : err.message || 'Không tải được lịch.';
    }
  }
  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-rec-id]');
    if (!btn) return;
    btn.disabled = true;
    try { await S.toggleRecurring(btn.dataset.recId, btn.dataset.recActive === 'true'); await load(); }
    catch (err) { btn.disabled = false; alert(err.message || 'Không cập nhật được lịch.'); }
  });
  window.FUTA.recurring = { render, mount: load };
})();
