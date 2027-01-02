(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  const mounted = new WeakMap();
  const replyForms = new Map();
  const reactions = { like:'👍', heart:'❤️', angry:'😡' };
  let peoplePopup = null;
  function closePeople() { peoplePopup?.remove(); peoplePopup = null; }
  function closePickers() {
    document.querySelectorAll('.chat-reaction-picker:not(.hidden)').forEach(p => {
      p.classList.add('hidden'); p.parentElement.querySelector('[data-reaction-toggle]')?.setAttribute('aria-expanded','false');
    });
  }
  async function showPeople(kind, id, filter, rect) {
    closePeople();
    const target = replyForms.get(kind)?.target(); if (!target) return;
    const popup = document.createElement('div'); popup.className = 'chat-people-popup';
    popup.setAttribute('role','dialog'); popup.setAttribute('aria-label','Người bày tỏ cảm xúc');
    popup.innerHTML = '<strong>Người bày tỏ cảm xúc</strong><button type="button" class="chat-people-close" aria-label="Đóng">×</button><p>Đang tải...</p>';
    document.body.append(popup); peoplePopup = popup;
    const place = () => {
      const w = popup.offsetWidth, h = popup.offsetHeight;
      popup.style.left = Math.max(8, Math.min(innerWidth-w-8, rect.right-w)) + 'px';
      popup.style.top = Math.max(8, rect.top-h-6 >= 8 ? rect.top-h-6 : Math.min(innerHeight-h-8,rect.bottom+6)) + 'px';
    };
    popup.querySelector('button').onclick = closePeople; place();
    try {
      const rows = await S.chatReactionPeople(kind,target,id);
      if (peoplePopup !== popup) return;
      const list = rows.filter(r => !filter || r.reaction === filter);
      popup.querySelector('p').innerHTML = list.length
        ? list.map(r => `<span class="chat-person-row"><span>${reactions[r.reaction] || ''}</span> ${UI.esc(r.name)}</span>`).join('')
        : 'Chưa có cảm xúc.';
    } catch (err) {
      if (peoplePopup !== popup) return;
      popup.querySelector('p').textContent = err.code === 'PGRST202' ? 'Hãy chạy chat_reaction_people.sql.' : 'Không tải được danh sách.';
    }
    place();
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePeople(); closePickers(); } });
  const imageCache = new Map();
  let cacheOwner = S.currentUser()?.id || null;
  S.subscribe(() => {
    const id = S.currentUser()?.id || null;
    if (id === cacheOwner) return;
    cacheOwner = id;
    for (const entry of imageCache.values()) entry.then(url => URL.revokeObjectURL(url)).catch(() => {});
    imageCache.clear();
    document.querySelector('.chat-lightbox')?.remove();
  });
  function imageUrl(id) {
    if (!imageCache.has(id)) {
      const entry = S.chatFileGet(id).then(file => {
        if (!/^image\/(png|jpeg|gif|webp)$/i.test(file.mime)) throw new Error('Định dạng ảnh không hỗ trợ.');
        const bytes = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], { type: file.mime }));
      }).catch(err => { imageCache.delete(id); throw err; });
      imageCache.set(id, entry);
      if (imageCache.size > 30) {
        const oldest = imageCache.keys().next().value;
        if (oldest !== id) { imageCache.get(oldest).then(url => URL.revokeObjectURL(url)).catch(() => {}); imageCache.delete(oldest); }
      }
    }
    return imageCache.get(id);
  }
  const thumbObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) { thumbObserver.unobserve(entry.target); loadThumb(entry.target); }
  }, { rootMargin: '100px' }) : null;
  function loadThumb(img) {
    imageUrl(img.dataset.chatThumb).then(url => { if (img.isConnected) img.src = url; }).catch(() => { img.alt = 'Không tải được ảnh'; });
  }
  function hydrateImages(container) {
    container.querySelectorAll('[data-chat-thumb]').forEach(img => thumbObserver ? thumbObserver.observe(img) : loadThumb(img));
  }
  async function openImage(id, trigger) {
    const url = await imageUrl(id);
    document.querySelector('.chat-lightbox')?.remove();
    const modal = document.createElement('div'); modal.className = 'chat-lightbox';
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-label', 'Xem ảnh');
    modal.innerHTML = '<div class="chat-lightbox-tools"><button type="button" data-zoom-out aria-label="Thu nhỏ">−</button><button type="button" data-zoom-fit>100%</button><button type="button" data-zoom-in aria-label="Phóng to">+</button><button type="button" data-lightbox-close aria-label="Đóng">×</button></div><div class="chat-lightbox-view"><img alt="Ảnh trong cuộc trò chuyện"></div>';
    const img = modal.querySelector('img'), view = modal.querySelector('.chat-lightbox-view'); img.src = url;
    let zoom = 1;
    const apply = () => { img.style.width = zoom === 1 ? '' : (zoom * 100) + '%'; img.classList.toggle('zoomed', zoom > 1); modal.querySelector('[data-zoom-fit]').textContent = Math.round(zoom*100)+'%'; };
    const close = () => { document.removeEventListener('keydown', key); modal.remove(); if (trigger.isConnected) trigger.focus(); };
    const key = e => { if (e.key === 'Escape') close(); else if (e.key === '+' || e.key === '=') { zoom = Math.min(4, zoom+.5); apply(); } else if (e.key === '-') { zoom = Math.max(1, zoom-.5); apply(); } };
    modal.querySelector('[data-lightbox-close]').onclick = close;
    modal.querySelector('[data-zoom-in]').onclick = () => { zoom = Math.min(4, zoom+.5); apply(); };
    modal.querySelector('[data-zoom-out]').onclick = () => { zoom = Math.max(1, zoom-.5); apply(); };
    modal.querySelector('[data-zoom-fit]').onclick = () => { zoom = 1; apply(); };
    modal.onclick = e => { if (e.target === modal || e.target === view) close(); };
    document.body.append(modal); document.addEventListener('keydown', key); modal.querySelector('[data-lightbox-close]').focus();
  }
  const refreshChats = () => document.dispatchEvent(new Event('fhs-chat-refresh'));
  const readBase64 = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  async function captureScreen() {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    try {
      const video = document.createElement('video'); video.srcObject = stream; video.muted = true;
      await video.play();
      const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      return canvas;
    } finally { stream.getTracks().forEach(t => t.stop()); }
  }
  function cropScreen(source) {
    return new Promise(resolve => {
      const overlay = document.createElement('div'); overlay.className = 'screen-crop-overlay';
      overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Chọn vùng chụp màn hình');
      overlay.innerHTML = '<div class="screen-crop-head">Kéo chuột để chọn vùng ảnh <button type="button" data-crop-cancel>Hủy</button><button type="button" data-crop-confirm disabled>Dùng ảnh</button></div><div class="screen-crop-frame"><canvas></canvas><div class="screen-crop-box"></div></div>';
      const frame = overlay.querySelector('.screen-crop-frame'), canvas = frame.querySelector('canvas'), box = frame.querySelector('.screen-crop-box');
      canvas.width = source.width; canvas.height = source.height; canvas.getContext('2d').drawImage(source, 0, 0);
      const confirm = overlay.querySelector('[data-crop-confirm]');
      let start = null, selection = null;
      const point = e => {
        const r = canvas.getBoundingClientRect();
        return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) };
      };
      canvas.onpointerdown = e => { start = point(e); selection = null; confirm.disabled = true; canvas.setPointerCapture(e.pointerId); box.style.display = 'none'; };
      canvas.onpointermove = e => {
        if (!start) return;
        const p = point(e), x = Math.min(start.x, p.x), y = Math.min(start.y, p.y), w = Math.abs(p.x-start.x), h = Math.abs(p.y-start.y);
        selection = { x, y, w, h };
        Object.assign(box.style, { display: 'block', left: x+'px', top: y+'px', width: w+'px', height: h+'px' });
      };
      canvas.onpointerup = () => { start = null; confirm.disabled = !selection || selection.w < 4 || selection.h < 4; };
      canvas.onpointercancel = () => { start = null; confirm.disabled = true; };
      const finish = value => { document.removeEventListener('keydown', key); overlay.remove(); resolve(value); };
      const key = e => { if (e.key === 'Escape') finish(null); };
      overlay.querySelector('[data-crop-cancel]').onclick = () => finish(null);
      confirm.onclick = () => {
        if (!selection) return;
        const r = canvas.getBoundingClientRect(), sx = source.width/r.width, sy = source.height/r.height;
        const out = document.createElement('canvas'); out.width = Math.max(1, Math.round(selection.w*sx)); out.height = Math.max(1, Math.round(selection.h*sy));
        out.getContext('2d').drawImage(source, selection.x*sx, selection.y*sy, selection.w*sx, selection.h*sy, 0, 0, out.width, out.height);
        finish(out);
      };
      document.body.append(overlay); document.addEventListener('keydown', key); overlay.querySelector('[data-crop-cancel]').focus();
    });
  }
  const canvasBlob = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  function message(m, kind, me, renderBody) {
    const anchor = `data-chat-message="${kind}:${m.id}"`;
    if (m.recalled) return `<div ${anchor}><em>Đã thu hồi tin nhắn</em></div>`;
    const body = m.file && m.body === '[Tệp đính kèm]' ? '' : `<div>${renderBody ? renderBody(m.body) : UI.esc(m.body)}</div>`;
    const isImage = m.file && /^image\/(png|jpeg|gif|webp)$/i.test(m.file.mime);
    const file = isImage ? `<button type="button" class="chat-thumb" data-chat-preview="${m.file.id}" aria-label="Phóng to ${UI.esc(m.file.name)}"><img data-chat-thumb="${m.file.id}" alt="${UI.esc(m.file.name)}"></button>` : m.file ? `<button type="button" class="chat-file-link" data-chat-file="${m.file.id}">📎 ${UI.esc(m.file.name)} · Tải tệp</button>` : '';
    const recall = m.senderId === me ? `<button type="button" class="chat-recall" data-chat-recall="${kind}:${m.id}">Thu hồi</button>` : '';
    const quote = m.reply ? `<button type="button" class="chat-reply-quote" data-chat-jump="${kind}:${m.reply.id}">
      <strong>${UI.esc(S.getUser(m.reply.senderId)?.name || 'Tin nhắn gốc')}</strong>
      <span>${UI.esc(m.reply.recalled ? 'Đã thu hồi' : m.reply.body || 'Tệp đính kèm')}</span></button>` : '';
    const buttons = Object.entries(reactions).map(([key, emoji]) => {
      return `<button type="button" class="chat-reaction-pick" data-chat-react="${kind}:${m.id}:${key}" title="${key === 'like' ? 'Thích' : key === 'heart' ? 'Thả tim' : 'Tức giận'}">${emoji}</button>`;
    }).join('');
    const counts = Object.entries(reactions).map(([key, emoji]) => {
      const r = (m.reactions || []).find(x => x.type === key);
      return r?.count ? `<button type="button" class="chat-reaction-count ${r.mine ? 'chosen' : ''}" data-reaction-people="${kind}:${m.id}:${key}" title="Xem người bày tỏ cảm xúc">${emoji} ${r.count}</button>` : '';
    }).join('');
    return `<div ${anchor}>${quote}${body}${file}<div class="chat-message-footer"><div class="chat-message-actions">
      <button type="button" class="chat-reply-btn" aria-label="Trả lời tin nhắn" title="Trả lời tin nhắn" data-chat-reply="${kind}:${m.id}" data-excerpt="${UI.esc(String(m.body || 'Tệp đính kèm').slice(0,180))}" data-sender="${UI.esc(m.senderId)}"><span aria-hidden="true">↩</span> Trả lời</button>
      ${recall}</div><div class="chat-reaction-corner">${counts}
      <button type="button" class="chat-reaction-toggle" data-reaction-toggle aria-label="Chọn cảm xúc" aria-expanded="false">☺</button>
      <div class="chat-reaction-picker hidden">${buttons}</div></div></div></div>`;
  }
  function mount(form, kind, getTarget) {
    if (!form || mounted.has(form)) return;
    const composer = form.querySelector('textarea');
    if (kind === 'group') form.addEventListener('submit', () => {
      const normalized = composer.value.replace(/(^|\s)@all(?=$|\s|[.,!?])/gi, '$1@All');
      if (normalized !== composer.value) {
        composer.value = normalized;
        composer.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, true);
    composer.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.altKey) {
        e.preventDefault();
        composer.setRangeText('\n', composer.selectionStart, composer.selectionEnd, 'end');
        composer.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (!e.repeat) form.requestSubmit();
      }
    });
    const bar = document.createElement('div');
    bar.className = 'chat-tools chat-tools-compact is-collapsed';
    bar.innerHTML = '<button type="button" data-pick>📎 Gửi tệp</button><div class="screen-capture-menu"><button type="button" data-screen title="Chụp vùng chọn" aria-label="Chụp vùng chọn"><span class="screen-capture-icon">Z</span></button><button type="button" data-screen-menu aria-expanded="false" aria-label="Chọn chế độ chụp">▾</button><div class="screen-capture-options" hidden><button type="button" data-capture-mode="region">Chụp vùng chọn</button><button type="button" data-capture-mode="full">Chụp toàn màn hình đã chọn</button></div></div><input type="file" hidden><span class="chat-file-status" role="status"></span><button type="button" data-clear hidden>Bỏ tệp</button>';
    const toggleTools = document.createElement('button'); toggleTools.type='button'; toggleTools.className='chat-tools-toggle'; toggleTools.textContent='＋'; toggleTools.title='Mở công cụ chat'; toggleTools.setAttribute('aria-expanded','false');
    toggleTools.onclick=()=>{ const collapsed=bar.classList.toggle('is-collapsed'); toggleTools.setAttribute('aria-expanded',String(!collapsed)); toggleTools.title=collapsed?'Mở công cụ chat':'Thu gọn công cụ'; };
    bar.prepend(toggleTools);
    form.before(bar);
    const input = bar.querySelector('input'), status = bar.querySelector('.chat-file-status'), clear = bar.querySelector('[data-clear]');
    let pending = null, target = null, sending = false, reply = null;
    const preview = document.createElement('div'); preview.className = 'chat-reply-preview hidden';
    composer.before(preview);
    function clearReply() { reply = null; preview.classList.add('hidden'); preview.innerHTML = ''; }
    replyForms.set(kind, {
      target: getTarget,
      select: (id, excerpt, sender) => {
        if (!getTarget()) return;
        reply = { id, target:String(getTarget()) };
        preview.innerHTML = `<span><strong>Trả lời ${UI.esc(S.getUser(sender)?.name || 'tin nhắn')}</strong><small>${UI.esc(excerpt)}</small></span><button type="button" aria-label="Hủy trả lời">×</button>`;
        preview.classList.remove('hidden'); preview.querySelector('button').onclick = clearReply; composer.focus();
      }
    });
    form.addEventListener('submit', async e => {
      if (!reply) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (pending) { status.textContent = 'Bỏ tệp để gửi trả lời văn bản.'; return; }
      const body = composer.value.trim(), current = reply;
      if (!body || sending || current.target !== String(getTarget())) return;
      sending = true;
      try {
        await S.chatReplySend(kind, current.target, current.id, body);
        if (composer.value.trim() === body) { composer.value = ''; composer.dispatchEvent(new Event('input', { bubbles:true })); }
        clearReply(); status.textContent = ''; refreshChats();
      } catch (err) { status.textContent = err.code === 'PGRST202' ? 'Hãy chạy chat_replies_reactions.sql.' : err.message; }
      finally { sending = false; }
    }, true);
    function reset() { pending = null; target = null; input.value = ''; status.textContent = ''; clear.hidden = true; }
    function stage(file) {
      if (!getTarget()) { status.textContent = 'Hãy chọn cuộc trò chuyện trước.'; return; }
      if (file.size > 3 * 1024 * 1024) { status.textContent = 'Tệp tối đa 3 MB.'; return; }
      pending = file; target = String(getTarget()); status.textContent = file.name; clear.hidden = false;
    }
    mounted.set(form, () => { if (target && target !== String(getTarget())) reset(); if (reply && reply.target !== String(getTarget())) clearReply(); });
    bar.querySelector('[data-pick]').onclick = () => input.click();
    input.onchange = () => { if (input.files[0]) stage(input.files[0]); };
    form.addEventListener('paste', e => {
      const file = Array.from(e.clipboardData?.files || []).find(f => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); stage(file); }
    });
    clear.onclick = reset;
    const menuButton = bar.querySelector('[data-screen-menu]'), options = bar.querySelector('.screen-capture-options');
    menuButton.onclick = () => { options.hidden = !options.hidden; menuButton.setAttribute('aria-expanded', String(!options.hidden)); };
    async function takeScreen(mode) {
      options.hidden = true; menuButton.setAttribute('aria-expanded', 'false');
      if (!getTarget()) { status.textContent = 'Hãy chọn cuộc trò chuyện trước.'; return; }
      if (!navigator.mediaDevices?.getDisplayMedia) { status.textContent = 'Trình duyệt không hỗ trợ chụp màn hình. Hãy gửi ảnh bằng nút Gửi tệp.'; return; }
      const captureTarget = String(getTarget());
      try {
        let canvas = await captureScreen();
        if (mode === 'region') canvas = await cropScreen(canvas);
        if (!canvas || String(getTarget()) !== captureTarget) return;
        const blob = await canvasBlob(canvas);
        if (!blob) throw new Error('Không tạo được ảnh.');
        stage(new File([blob], 'anh-man-hinh-' + Date.now() + '.png', { type: 'image/png' }));
      } catch (_) { status.textContent = 'Đã hủy hoặc không chụp được màn hình.'; }
    }
    bar.querySelector('[data-screen]').onclick = () => takeScreen('region');
    bar.querySelectorAll('[data-capture-mode]').forEach(button => { button.onclick = () => takeScreen(button.dataset.captureMode); });
    form.addEventListener('submit', async e => {
      if (!pending) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (sending || target !== String(getTarget())) { reset(); return; }
      const file = pending, text = form.querySelector('textarea');
      const body = text.value;
      sending = true; status.textContent = 'Đang gửi...';
      try {
        await S.chatFileSend(kind, target, body, file, await readBase64(file));
        if (text.value === body) text.value = '';
        text.dispatchEvent(new Event('input', { bubbles: true }));
        reset(); refreshChats();
      } catch (err) { status.textContent = err.message || 'Không gửi được tệp.'; }
      finally { sending = false; }
    }, true);
  }
  document.addEventListener('pointerdown', e => {
    if(e.pointerType==='touch') {
      document.querySelectorAll('.dm-bubble.is-touched').forEach(n=>n.classList.remove('is-touched'));
      e.target.closest('.dm-bubble')?.classList.add('is-touched');
    }
  });
  document.addEventListener('click', async e => {
    const toggle = e.target.closest('[data-reaction-toggle]'), count = e.target.closest('[data-reaction-people]');
    if (peoplePopup && !peoplePopup.contains(e.target)) closePeople();
    if (toggle) {
      const picker = toggle.parentElement.querySelector('.chat-reaction-picker'), open = picker.classList.contains('hidden');
      closePickers(); picker.classList.toggle('hidden', !open); toggle.setAttribute('aria-expanded', String(open)); return;
    }
    if (count) {
      const [kind,id,filter] = count.dataset.reactionPeople.split(':');
      closePickers(); await showPeople(kind,id,filter,count.getBoundingClientRect()); return;
    }
    if (!e.target.closest('.chat-reaction-picker')) closePickers();
    const replyBtn = e.target.closest('[data-chat-reply]'), react = e.target.closest('[data-chat-react]'), jump = e.target.closest('[data-chat-jump]');
    if (replyBtn || react || jump) {
      try {
        if (replyBtn) {
          const [kind,id] = replyBtn.dataset.chatReply.split(':');
          replyForms.get(kind)?.select(id, replyBtn.dataset.excerpt, replyBtn.dataset.sender);
        } else if (react) {
          const [kind,id,reaction] = react.dataset.chatReact.split(':');
          const target = replyForms.get(kind)?.target(); if (!target) return;
          const rect = react.closest('.chat-reaction-corner').getBoundingClientRect();
          closePickers();
          await S.chatReact(kind, target, id, reaction); refreshChats();
          await showPeople(kind,id,null,rect);
        } else {
          const [kind,id] = jump.dataset.chatJump.split(':');
          const node = document.querySelector(`[data-chat-message="${kind}:${id}"]`);
          if (node) { node.scrollIntoView({ block:'center', behavior:'smooth' }); node.classList.add('chat-jump-highlight'); setTimeout(() => node.classList.remove('chat-jump-highlight'), 2200); }
          else {
            const target = replyForms.get(kind)?.target(); if (!target) return;
            const original = await S.chatOriginal(kind, target, id);
            if (!original) { alert('Tin gốc không còn khả dụng.'); return; }
            const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
            overlay.innerHTML = `<div class="chat-profile-card" role="dialog" aria-modal="true"><button type="button" class="chat-profile-close">×</button><h3>Tin nhắn gốc</h3><strong>${UI.esc(S.getUser(original.senderId)?.name || '')}</strong><p>${UI.esc(original.recalled ? 'Đã thu hồi' : original.body)}</p></div>`;
            const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
            const key = ev => { if (ev.key === 'Escape') close(); };
            overlay.querySelector('button').onclick = close; overlay.onclick = ev => { if (ev.target === overlay) close(); };
            document.body.append(overlay); document.addEventListener('keydown', key); overlay.querySelector('button').focus();
          }
        }
      } catch (err) { alert(err.code === 'PGRST202' ? 'Hãy chạy chat_replies_reactions.sql trên Supabase.' : err.message || 'Thao tác thất bại.'); }
      return;
    }
    const file = e.target.closest('[data-chat-file]'), preview = e.target.closest('[data-chat-preview]'), recall = e.target.closest('[data-chat-recall]'), dissolve = e.target.closest('[data-dissolve-group]');
    if (!file && !preview && !recall && !dissolve) return;
    try {
      if (preview) {
        await openImage(preview.dataset.chatPreview, preview);
      } else if (file) {
        const result = await S.chatFileGet(file.dataset.chatFile);
        const bytes = Uint8Array.from(atob(result.data), c => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
        const a = document.createElement('a'); a.href = url; a.download = result.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (recall) {
        if (!confirm('Thu hồi tin nhắn này cho mọi người?')) return;
        const [kind, id] = recall.dataset.chatRecall.split(':'); await S.chatRecall(kind, id); refreshChats();
      } else if (dissolve) {
        if (!confirm('Giải tán nhóm sẽ xóa toàn bộ tin nhắn và tệp của nhóm. Tiếp tục?')) return;
        await S.dissolveGroup(dissolve.dataset.dissolveGroup); refreshChats();
      }
    } catch (err) { alert(err.message || 'Thao tác thất bại.'); }
  });
  window.FUTA.chatTools = { mount, message, hydrateImages, refresh: form => mounted.get(form)?.() };
})();
