(function () {
  const S=window.FUTA.store, UI=window.FUTA.ui;
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-org-history-kind]'); if(!btn) return;
    const overlay=document.createElement('div'); overlay.className='chat-profile-overlay';
    overlay.innerHTML='<div class="chat-profile-card" role="dialog" aria-modal="true" aria-label="Lịch sử"><button type="button" class="chat-profile-close" aria-label="Đóng">×</button><h3>Lịch sử '+(btn.dataset.orgHistoryKind==='project'?'dự án':'phòng ban')+'</h3><p>Mã · '+UI.esc(btn.dataset.orgHistoryId)+'</p><div class="org-history-list" role="status">Đang tải...</div></div>';
    const close=()=>{ overlay.remove(); document.removeEventListener('keydown',key); };
    const key=ev=>{ if(ev.key==='Escape') close(); };
    overlay.onclick=ev=>{ if(ev.target===overlay || ev.target.closest('.chat-profile-close')) close(); };
    document.body.append(overlay); document.addEventListener('keydown',key); overlay.querySelector('button').focus();
    const list=overlay.querySelector('.org-history-list');
    try {
      const rows=await S.getOrgHistory(btn.dataset.orgHistoryKind,btn.dataset.orgHistoryId);
      list.innerHTML=rows.length ? rows.map(r=>`<div class="org-history-entry"><strong>${UI.esc(r.action==='created'?'Đã tạo':'Đã cập nhật')} · ${UI.esc(r.actorName || '')}</strong><small>ID người thực hiện · ${UI.esc(r.actorId || '')}</small><small>${UI.esc(S.formatDateTime(r.time))}</small></div>`).join('') : 'Chưa có lịch sử được ghi nhận.';
    } catch(err) { list.textContent=err.code==='PGRST202'?'Hãy chạy organization_history.sql trên Supabase.':err.message || 'Không tải được lịch sử.'; }
  });
})();