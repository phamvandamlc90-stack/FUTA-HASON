(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  function portrait(user) {
    const src = user.avatarUrl || '';
    return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src)
      ? `<img class="profile-photo" src="${src}" alt="">`
      : UI.esc(user.initials || user.name.slice(0,2).toUpperCase());
  }
  function avatar(id, online = false) {
    const user = S.getUser(id);
    if (!user) return '';
    return `<button type="button" class="chat-avatar ${online ? 'is-online' : ''}" data-chat-profile="${UI.esc(id)}" aria-label="Hồ sơ ${UI.esc(user.name)}${online ? ', đang online' : ''}">${portrait(user)}</button>`;
  }
  function zoom(id) {
    const user=S.getUser(id); if(!user) return;
    const overlay=document.createElement('div'); overlay.className='profile-zoom-overlay';
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','Ảnh đại diện '+user.name);
    overlay.innerHTML=`<button type="button" data-zoom-close aria-label="Đóng">×</button><div class="profile-zoom-portrait">${portrait(user)}</div><button type="button" class="profile-zoom-details" data-zoom-profile>Xem hồ sơ</button>`;
    const close=()=>{ overlay.remove(); document.removeEventListener('keydown',key); };
    const key=e=>{ if(e.key==='Escape') { e.stopImmediatePropagation(); close(); } };
    overlay.onclick=e=>{ if(e.target===overlay || e.target.closest('[data-zoom-close]')) close();
      else if(e.target.closest('[data-zoom-profile]')) { close(); show(id); } };
    document.body.append(overlay); document.addEventListener('keydown',key,true);
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-profile-zoom],#directChat .chat-avatar');
    if(!button) return;
    const id=button.dataset.profileZoom || button.dataset.chatProfile;
    if(id) { e.preventDefault(); e.stopImmediatePropagation(); zoom(id); }
  },true);
  function show(id) {
    const user = S.getUser(id);
    if (!user) return;
    const own = S.currentUser()?.id === id;
    const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','Hồ sơ thành viên');
    const phone = user.phone || '';
    overlay.innerHTML = `<div class="chat-profile-card"><button type="button" class="chat-profile-close" aria-label="Đóng">×</button>
      <button type="button" class="profile-zoom-trigger" data-profile-zoom="${UI.esc(id)}" aria-label="Phóng to ảnh đại diện"><span class="chat-profile-initials">${portrait(user)}</span></button>
      <h3>${UI.esc(user.name)}</h3><p>${UI.esc(user.role || 'Thành viên')}</p>
      ${own ? '<button type="button" class="chat-profile-edit" aria-label="Chỉnh sửa hồ sơ">✎ Chỉnh sửa</button>' : ''}
      ${own ? '' : '<button type="button" class="btn btn-primary" data-profile-message>Nhắn tin</button>'}
      <dl class="chat-profile-details"><dt>Phòng ban</dt><dd>${UI.esc(S.getDept(user.deptId).name)}</dd><dt>Cấp</dt><dd>${UI.esc(user.tier)}</dd>
      <dt>Điện thoại</dt><dd>${phone ? `<a href="tel:${UI.esc(phone.replace(/[^+0-9]/g,''))}">${UI.esc(phone)}</a>` : 'Chưa cập nhật'}</dd>
      <dt>Email công việc</dt><dd>${UI.esc(user.workEmail || user.email || 'Chưa cập nhật')}</dd>
      <dt>Giới thiệu</dt><dd class="chat-profile-bio">${UI.esc(user.bio || 'Chưa cập nhật')}</dd></dl>
      ${own ? `<form class="chat-profile-form hidden"><label>Ảnh đại diện<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
        <div class="profile-photo-preview chat-profile-initials">${portrait(user)}</div>
        <button type="button" class="btn btn-secondary" data-remove-photo>Xóa ảnh đại diện</button>
        <label>Số điện thoại<input class="input" type="tel" name="phone" maxlength="30" value="${UI.esc(phone)}"></label>
        <label>Email công việc<input class="input" type="email" name="email" maxlength="254" value="${UI.esc(user.workEmail || user.email || '')}"></label>
        <label>Giới thiệu ngắn<textarea class="textarea" name="bio" maxlength="280" placeholder="Giới thiệu về bạn...">${UI.esc(user.bio || '')}</textarea></label>
        <div class="chat-profile-form-actions"><button type="button" class="btn btn-secondary" data-profile-cancel>Hủy</button><button type="submit" class="btn btn-primary">Lưu</button></div>
        <div class="chat-profile-error" role="status"></div></form>` : ''}</div>`;
    const previous = document.activeElement;
    const close = () => { document.removeEventListener('keydown', key); overlay.remove(); if (previous?.isConnected) previous.focus(); };
    const key = e => { if (e.key === 'Escape') close(); };
    overlay.querySelector('.chat-profile-close').onclick = close;
    const message = overlay.querySelector('[data-profile-message]');
    if (message) message.onclick = () => {
      close();
      document.dispatchEvent(new CustomEvent('fhs-open-direct', { detail: { id } }));
    };
    const edit = overlay.querySelector('.chat-profile-edit'), form = overlay.querySelector('.chat-profile-form');
    if (edit && form) {
      let photo = user.avatarUrl || '', photoChanged = false, processing = false;
      const preview = form.querySelector('.profile-photo-preview'), photoInput = form.elements.photo;
      const errorBox = form.querySelector('.chat-profile-error');
      const resetPhoto = () => { photo = user.avatarUrl || ''; photoChanged = false; photoInput.value = ''; preview.innerHTML = portrait(user); errorBox.textContent = ''; };
      photoInput.onchange = async () => {
        const file = photoInput.files[0]; if (!file) return;
        if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) { errorBox.textContent = 'Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB.'; photoInput.value = ''; return; }
        processing = true; form.querySelector('[type=submit]').disabled = true;
        try {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
          const size = Math.min(bitmap.width, bitmap.height);
          canvas.getContext('2d').drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 256, 256);
          bitmap.close(); photo = canvas.toDataURL('image/jpeg', 0.82); photoChanged = true;
          preview.innerHTML = portrait({ ...user, avatarUrl: photo }); errorBox.textContent = '';
        } catch (_) { errorBox.textContent = 'Không đọc được ảnh đã chọn.'; }
        finally { processing = false; form.querySelector('[type=submit]').disabled = false; }
      };
      form.querySelector('[data-remove-photo]').onclick = () => { if (processing) return; photo = ''; photoChanged = true; photoInput.value = ''; preview.innerHTML = portrait({ ...user, avatarUrl: '' }); };
      const details = overlay.querySelector('.chat-profile-details');
      edit.onclick = () => { details.classList.add('hidden'); edit.classList.add('hidden'); form.classList.remove('hidden'); form.elements.phone.focus(); };
      form.querySelector('[data-profile-cancel]').onclick = () => { if (processing) return; form.reset(); resetPhoto(); form.classList.add('hidden'); details.classList.remove('hidden'); edit.classList.remove('hidden'); };
      form.onsubmit = async e => {
        e.preventDefault(); const fd = new FormData(form), submit = form.querySelector('[type=submit]'); submit.disabled = true;
        const result = await S.updateOwnProfile(fd.get('phone'), fd.get('email'), fd.get('bio'), photoChanged ? photo : null);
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
  window.FUTA.chatProfile = { avatar, show, portrait, zoom };
})();
