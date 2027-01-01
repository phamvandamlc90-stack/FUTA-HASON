(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  function avatar(id, online = false) {
    const user = S.getUser(id);
    if (!user) return '';
    return `<button type="button" class="chat-avatar ${online ? 'is-online' : ''}" data-chat-profile="${UI.esc(id)}" aria-label="Hồ sơ ${UI.esc(user.name)}${online ? ', đang online' : ''}">${UI.esc(user.initials || user.name.slice(0,2).toUpperCase())}</button>`;
  }
  function show(id) {
    const user = S.getUser(id);
    if (!user) return;
    const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','Hồ sơ thành viên');
    const phone = user.phone || '';
    overlay.innerHTML = `<div class="chat-profile-card"><button type="button" class="chat-profile-close" aria-label="Đóng">×</button>
      <div class="chat-profile-initials">${UI.esc(user.initials || user.name.slice(0,2).toUpperCase())}</div>
      <h3>${UI.esc(user.name)}</h3><p>${UI.esc(user.role || 'Thành viên')}</p>
      <dl><dt>Phòng ban</dt><dd>${UI.esc(S.getDept(user.deptId).name)}</dd><dt>Cấp</dt><dd>${UI.esc(user.tier)}</dd>
      <dt>Điện thoại</dt><dd>${phone ? `<a href="tel:${UI.esc(phone.replace(/[^+0-9]/g,''))}">${UI.esc(phone)}</a>` : 'Chưa cập nhật'}</dd>
      <dt>Email</dt><dd>${UI.esc(user.email || 'Chưa cập nhật')}</dd></dl></div>`;
    const previous = document.activeElement;
    const close = () => { document.removeEventListener('keydown', key); overlay.remove(); if (previous?.isConnected) previous.focus(); };
    const key = e => { if (e.key === 'Escape') close(); };
    overlay.querySelector('.chat-profile-close').onclick = close;
    overlay.onclick = e => { if (e.target === overlay) close(); };
    document.body.append(overlay); document.addEventListener('keydown', key); overlay.querySelector('.chat-profile-close').focus();
  }
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-chat-profile]');
    if (button) { e.preventDefault(); e.stopPropagation(); show(button.dataset.chatProfile); }
  });
  window.FUTA.chatProfile = { avatar, show };
})();
