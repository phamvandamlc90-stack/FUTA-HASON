(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  const mounted = new WeakMap();
  const refreshChats = () => document.dispatchEvent(new Event('fhs-chat-refresh'));
  const readBase64 = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  function message(m, kind, me) {
    if (m.recalled) return '<em>Đã thu hồi tin nhắn</em>';
    const body = m.file && m.body === '[Tệp đính kèm]' ? '' : `<div>${UI.esc(m.body)}</div>`;
    const file = m.file ? `<button type="button" class="chat-file-link" data-chat-file="${m.file.id}">📎 ${UI.esc(m.file.name)} · Tải tệp</button>${/^image\/(png|jpeg|gif|webp)$/i.test(m.file.mime) ? `<button type="button" class="chat-recall" data-chat-preview="${m.file.id}">Xem ảnh</button>` : ''}` : '';
    const recall = m.senderId === me ? `<button type="button" class="chat-recall" data-chat-recall="${kind}:${m.id}">Thu hồi</button>` : '';
    return body + file + recall;
  }
  function mount(form, kind, getTarget) {
    if (!form || mounted.has(form)) return;
    const bar = document.createElement('div');
    bar.className = 'chat-tools';
    bar.innerHTML = '<button type="button" data-pick>📎 Gửi tệp</button><button type="button" data-screen>▣ Chụp màn hình</button><input type="file" hidden><span class="chat-file-status" role="status"></span><button type="button" data-clear hidden>Bỏ tệp</button>';
    form.before(bar);
    const input = bar.querySelector('input'), status = bar.querySelector('span'), clear = bar.querySelector('[data-clear]');
    let pending = null, target = null, sending = false;
    function reset() { pending = null; target = null; input.value = ''; status.textContent = ''; clear.hidden = true; }
    function stage(file) {
      if (!getTarget()) { status.textContent = 'Hãy chọn cuộc trò chuyện trước.'; return; }
      if (file.size > 3 * 1024 * 1024) { status.textContent = 'Tệp tối đa 3 MB.'; return; }
      pending = file; target = String(getTarget()); status.textContent = file.name; clear.hidden = false;
    }
    mounted.set(form, () => { if (target && target !== String(getTarget())) reset(); });
    bar.querySelector('[data-pick]').onclick = () => input.click();
    input.onchange = () => { if (input.files[0]) stage(input.files[0]); };
    form.addEventListener('paste', e => {
      const file = Array.from(e.clipboardData?.files || []).find(f => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); stage(file); }
    });
    clear.onclick = reset;
    bar.querySelector('[data-screen]').onclick = async () => {
      if (!getTarget()) { status.textContent = 'Hãy chọn cuộc trò chuyện trước.'; return; }
      if (!navigator.mediaDevices?.getDisplayMedia) { status.textContent = 'Trình duyệt không hỗ trợ chụp màn hình. Hãy gửi ảnh bằng nút Gửi tệp.'; return; }
      let stream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const video = document.createElement('video'); video.srcObject = stream; video.muted = true;
        await video.play();
        const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Không tạo được ảnh.');
        stage(new File([blob], 'anh-man-hinh-' + Date.now() + '.png', { type: 'image/png' }));
      } catch (_) { status.textContent = 'Đã hủy hoặc không chụp được màn hình.'; }
      finally { stream?.getTracks().forEach(t => t.stop()); }
    };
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
  document.addEventListener('click', async e => {
    const file = e.target.closest('[data-chat-file]'), preview = e.target.closest('[data-chat-preview]'), recall = e.target.closest('[data-chat-recall]'), dissolve = e.target.closest('[data-dissolve-group]');
    if (!file && !preview && !recall && !dissolve) return;
    try {
      if (preview) {
        const existing = preview.parentElement.querySelector('.chat-image-preview');
        if (existing) { existing.remove(); return; }
        const result = await S.chatFileGet(preview.dataset.chatPreview);
        if (!/^image\/(png|jpeg|gif|webp)$/i.test(result.mime)) return;
        const bytes = Uint8Array.from(atob(result.data), c => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: result.mime }));
        const img = document.createElement('img'); img.className = 'chat-image-preview'; img.alt = result.name;
        img.onload = img.onerror = () => URL.revokeObjectURL(url); img.src = url; preview.after(img);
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
  window.FUTA.chatTools = { mount, message, refresh: form => mounted.get(form)?.() };
})();
