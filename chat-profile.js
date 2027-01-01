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
    const own = S.currentUser()?.id === id;
    const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','Hồ sơ thành viên');
    const phone = user.phone || '';
    overlay.innerHTML = `<div class="chat-profile-card"><button type="button" class="chat-profile-close" aria-label="Đóng">×</button>
      <div class="chat-profile-initials">${UI.esc(user.initials || user.name.slice(0,2).toUpperCase())}</div>
      <h3>${UI.esc(user.name)}</h3><p>${UI.esc(user.role || 'Thành viên')}</p>
      ${own ? '<button type="button" class="chat-profile-edit" aria-label="Chỉnh sửa hồ sơ">✎ Chỉnh sửa</button>' : ''}
      <dl class="chat-profile-details"><dt>Phòng ban</dt><dd>${UI.esc(S.getDept(user.deptId).name)}</dd><dt>Cấp</dt><dd>${UI.esc(user.tier)}</dd>
      <dt>Điện thoại</dt><dd>${phone ? `<a href="tel:${UI.esc(phone.replace(/[^+0-9]/g,''))}">${UI.esc(phone)}</a>` : 'Chưa cập nhật'}</dd>
      <dt>Email công việc</dt><dd>${UI.esc(user.workEmail || user.email || 'Chưa cập nhật')}</dd>
      <dt>Giới thiệu</dt><dd class="chat-profile-bio">${UI.esc(user.bio || 'Chưa cập nhật')}</dd></dl>
      ${own ? `<form class="chat-profile-form hidden"><label>Số điện thoại<input class="input" type="tel" name="phone" maxlength="30" value="${UI.esc(phone)}"></label>
        <label>Email công việc<input class="input" type="email" name="email" maxlength="254" value="${UI.esc(user.workEmail || user.email || '')}"></label>
        <label>Giới thiệu ngắn<textarea class="textarea" name="bio" maxlength="280" placeholder="Giới thiệu về bạn...">${UI.esc(user.bio || '')}</textarea></label>
        <div class="chat-profile-form-actions"><button type="button" class="btn btn-secondary" data-profile-cancel>Hủy</button><button type="submit" class="btn btn-primary">Lưu</button></div>
        <div class="chat-profile-error" role="status"></div></form>` : ''}</div>`;
    const previous = document.activeElement;
    const close = () => { document.removeEventListener('keydown', key); overlay.remove(); if (previous?.isConnected) previous.focus(); };
    const key = e => { if (e.key === 'Escape') close(); };
    overlay.querySelector('.chat-profile-close').onclick = close;
    const edit = overlay.querySelector('.chat-profile-edit'), form = overlay.querySelector('.chat-profile-form');
    if (edit && form) {
      const details = overlay.querySelector('.chat-profile-details');
      edit.onclick = () => { details.classList.add('hidden'); edit.classList.add('hidden'); form.classList.remove('hidden'); form.elements.phone.focus(); };
      form.querySelector('[data-profile-cancel]').onclick = () => { form.reset(); form.classList.add('hidden'); details.classList.remove('hidden'); edit.classList.remove('hidden'); };
      form.onsubmit = async e => {
        e.preventDefault(); const fd = new FormData(form), submit = form.querySelector('[type=submit]'); submit.disabled = true;
        const result = await S.updateOwnProfile(fd.get('phone'), fd.get('email'), fd.get('bio'));
        if (result.ok) { close(); show(id); }
        else { form.querySelector('.chat-profile-error').textContent = result.error || 'Không lưu được hồ sơ.'; submit.disabled = false; }
      };
    }
    overlay.onclick = e => { if (e.target === overlay) close(); };
    document.body.append(overlay); document.addEventListener('keydown', key); overlay.querySelector('.chat-profile-close').focus();
  }
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-chat-profile]');
    if (button) { e.preventDefault(); e.stopPropagation(); show(button.dataset.chatProfile); }
  });
  window.FUTA.chatProfile = { avatar, show };
})();
