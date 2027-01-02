(function () {
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;
  let peer = null, presence = [], messages = [], busy = false, sending = false, error = '';
  const drafts = new Map();
  let lastMessages = '', owner = null;
  function ensureOwner() {
    const id = S.currentUser()?.id || null;
    if (id !== owner) {
      owner = id; peer = null; presence = []; messages = []; error = ''; lastMessages = ''; drafts.clear();
      if (root()) document.getElementById('dmInput').value = '';
    }
  }
  const root = () => document.getElementById('directChat');
  function render() {
    return `<section id="directChat" class="dm-layout">
      <aside class="dm-sidebar"><h3>Thành viên</h3><p>Trạng thái cập nhật khoảng 15 giây.</p><input type="search" class="input dm-search" id="dmSearch" aria-label="Tìm người chat" placeholder="Tên, phòng ban, điện thoại..."><div id="dmMembers"></div></aside>
      <div class="dm-main"><header class="dm-heading"><span class="chat-member-chip"><span id="dmAvatar"></span><span id="dmHeading">Chọn thành viên để chat 1-1</span></span><button type="button" id="dmClear" class="btn btn-sm btn-secondary hidden">Xóa chat</button></header>
      <div id="dmMessages" class="dm-messages"></div><div id="dmError" role="status"></div>
      <form id="dmForm"><textarea id="dmInput" maxlength="4000" placeholder="Nhập tin nhắn..." disabled></textarea><button class="btn btn-primary" type="submit" disabled>Gửi</button></form></div></section>`;
  }
  function paint() {
    if (!root()) return;
    const me = S.currentUser();
    if (!me) return;
    window.FUTA.chatTools.refresh(document.getElementById('dmForm'));
    const online = new Set(presence.filter(p => p.online).map(p => p.userId));
    const latest = new Map((window.FUTA.chatUnread?.recentDirect() || []).map(n => [n.peerId, Date.parse(n.latestAt) || 0]));
    const users = S.getUsers().filter(u => u.id !== me.id && u.status === 'active')
      .sort((a,b) => (latest.get(b.id) || 0) - (latest.get(a.id) || 0) || Number(online.has(b.id)) - Number(online.has(a.id)) || a.name.localeCompare(b.name, 'vi'));
    const unread = new Map((window.FUTA.chatUnread?.direct() || []).map(n => [n.peerId, Number(n.count)]));
    document.getElementById('dmMembers').innerHTML = users.filter(u => window.FUTA.directory.matches(document.getElementById('dmSearch')?.value || '', window.FUTA.directory.userValues(u))).map(u => `<div class="dm-member ${peer === u.id ? 'selected' : ''}">${window.FUTA.chatProfile.avatar(u.id, online.has(u.id))}
      <button type="button" class="dm-peer-select" data-dm-peer="${UI.esc(u.id)}"><span><strong>${UI.esc(u.name)}</strong><small>${online.has(u.id) ? 'Online' : 'Offline'} · ${UI.esc(u.role)}${u.phone ? ' · ' + UI.esc(u.phone) : ''}</small></span>${unread.get(u.id) ? `<span class="chat-unread-badge" aria-label="${unread.get(u.id)} tin chưa đọc">${unread.get(u.id) > 99 ? '99+' : unread.get(u.id)}</span>` : ''}</button></div>`).join('') || '<p>Chưa có thành viên khác.</p>';
    const selected = users.find(u => u.id === peer);
    document.getElementById('dmHeading').textContent = selected ? selected.name : 'Chọn thành viên để chat 1-1';
    document.getElementById('dmAvatar').innerHTML = selected ? window.FUTA.chatProfile.avatar(selected.id, online.has(selected.id)) : '';
    document.getElementById('dmClear').classList.toggle('hidden', !selected);
    const input = document.getElementById('dmInput');
    input.disabled = !selected;
    document.querySelector('#dmForm [type=submit]').disabled = !selected || sending;
    document.getElementById('dmError').textContent = error;
    const signature = JSON.stringify([peer, messages]);
    if (signature !== lastMessages) {
      const box = document.getElementById('dmMessages');
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.innerHTML = messages.map(m => `<div class="dm-bubble ${m.senderId === me.id ? 'mine' : ''}">${window.FUTA.chatTools.message(m, 'direct', me.id)}<small>${UI.esc(S.formatDateTime(m.time))}</small></div>`).join('') || '<p>Chưa có tin nhắn.</p>';
      window.FUTA.chatTools.hydrateImages(box);
      if (atBottom || !lastMessages) box.scrollTop = box.scrollHeight;
      lastMessages = signature;
    }
  }
  async function sync() {
    ensureOwner();
    if (!S.currentUser() || document.visibilityState !== 'visible' || busy) return;
    const requested = peer, requestedOwner = owner;
    busy = true;
    try {
      const result = await S.syncDirectChat(requested);
      if (S.currentUser()?.id !== requestedOwner) return;
      presence = result.presence || [];
      if (requested === peer) messages = result.messages || [];
      error = '';
    } catch (err) {
      if (S.currentUser()?.id !== requestedOwner) return;
      if (err.code === 'PGRST202' || /fhs_direct_sync.*(schema cache|not find|not exist)/i.test(err.message || '')) {
        error = 'Supabase chưa có hàm chat. Hãy chạy direct_chat.sql trong SQL Editor.';
      } else if (err.message === 'UNAUTHORIZED' || err.status === 401) {
        error = 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.';
      } else if (err instanceof TypeError) {
        error = 'Không kết nối được Supabase. Kiểm tra Internet rồi thử lại.';
      } else {
        error = `Không tải được chat: ${err.message || 'Lỗi máy chủ'}`;
      }
    }
    finally { busy = false; paint(); if (root()) document.dispatchEvent(new Event('fhs-chat-visible')); if (requested !== peer) sync(); }
  }
  function mount() {
    ensureOwner();
    lastMessages = '';
    const input = document.getElementById('dmInput');
    document.getElementById('dmClear').onclick = async () => {
      const target = peer;
      if (!target || !confirm('Xóa lịch sử chat khỏi tài khoản của bạn? Người kia vẫn giữ lịch sử.')) return;
      try {
        await S.clearDirectChat(target);
        drafts.delete(target);
        if (peer === target) { messages = []; lastMessages = ''; input.value = ''; paint(); }
        window.FUTA.chatUnread?.refresh(); sync();
      } catch (err) { error = err.code === 'PGRST202' ? 'Hãy chạy direct_clear.sql trên Supabase.' : err.message; paint(); }
    };
    window.FUTA.chatTools.mount(document.getElementById('dmForm'), 'direct', () => peer);
    if (peer) input.value = drafts.get(peer) || '';
    input.addEventListener('input', () => { if (peer) drafts.set(peer, input.value); });
    document.getElementById('dmForm').addEventListener('submit', async e => {
      e.preventDefault();
      const target = peer, body = input.value.trim();
      if (!target || !body || sending) return;
      sending = true; paint();
      try {
        await S.sendDirectChat(target, body);
        if (drafts.get(target)?.trim() === body) drafts.delete(target);
        if (peer === target && input.value.trim() === body) input.value = '';
        await sync();
      } catch (err) { error = err.message || 'Gửi tin nhắn thất bại.'; }
      finally { sending = false; paint(); }
    });
    paint(); sync();
  }
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-dm-peer]');
    if (!button || !root()) return;
    peer = button.dataset.dmPeer; messages = []; error = ''; lastMessages = '';
    document.getElementById('dmInput').value = drafts.get(peer) || '';
    paint(); sync();
  });
  document.addEventListener('fhs-dm-search', paint);
  setInterval(sync, 15000);
  document.addEventListener('fhs-chat-refresh', sync);
  document.addEventListener('fhs-unread-change', paint);
  S.subscribe(() => { if ((S.currentUser()?.id || null) !== owner) sync(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  function select(peerId) {
    if (!root()) return;
    peer = peerId; messages = []; error = ''; lastMessages = '';
    document.getElementById('dmInput').value = drafts.get(peer) || ''; paint(); sync();
  }
  function openConversation() {
    if (!root() || document.visibilityState !== 'visible' || !peer) return null;
    const through = Math.max(0, ...messages.filter(m => m.senderId === peer && !m.recalled).map(m => Number(m.id)));
    return { peer, through };
  }
  window.FUTA.direct = { render, mount, select, openConversation };
})();
