(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  let selected = null, groups = [], messages = [], busy = false, owner = null, error = '', signature = '';
  const drafts = new Map();
  const root = () => document.getElementById('groupChat');
  function mountMentions(input) {
    const list = document.createElement('div');
    list.className = 'group-mention-list hidden'; list.setAttribute('role', 'listbox');
    input.before(list);
    let matches = [], index = 0, range = null;
    const hide = () => { list.classList.add('hidden'); range = null; input.removeAttribute('aria-activedescendant'); };
    function draw() {
      list.innerHTML = matches.map((m, i) => `<button type="button" role="option" id="mention-option-${i}" aria-selected="${i === index}" data-mention-index="${i}" class="${i === index ? 'selected' : ''}">${m.all ? '@All · Tất cả thành viên' : UI.esc(m.name)}</button>`).join('');
      list.classList.remove('hidden');
      input.setAttribute('aria-activedescendant', 'mention-option-' + index);
      list.children[index]?.scrollIntoView({ block: 'nearest' });
    }
    function update() {
      if (!selected || input.selectionStart !== input.selectionEnd) return hide();
      const end = input.selectionStart, before = input.value.slice(0, end);
      const match = before.match(/(?:^|\s)@([^@\n]*)$/);
      if (!match || match[1].length > 80) return hide();
      const group = groups.find(g => String(g.id) === selected);
      const query = match[1].toLocaleLowerCase('vi');
      matches = (group?.members || []).map(id => S.getUser(id)).filter(Boolean)
        .filter(u => u.name.toLocaleLowerCase('vi').includes(query));
      if (group && 'all'.includes(query)) matches.unshift({ name: 'All', all: true });
      if (!matches.length) return hide();
      range = { start: end - match[1].length - 1, end }; index = 0; draw();
    }
    function choose(i) {
      if (!range || !matches[i]) return;
      input.setRangeText('@' + matches[i].name + ' ', range.start, range.end, 'end');
      hide(); input.focus(); input.dispatchEvent(new Event('input', { bubbles: true }));
      hide();
    }
    input.addEventListener('input', update);
    input.addEventListener('click', update);
    input.addEventListener('blur', hide);
    input.addEventListener('keydown', e => {
      if (!range || e.isComposing || e.keyCode === 229) return;
      if (e.altKey && e.key === 'Enter') { hide(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); index = (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length; draw();
      } else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(index); }
      else if (e.key === 'Escape') { e.preventDefault(); hide(); }
    }, true);
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => { const btn = e.target.closest('[data-mention-index]'); if (btn) choose(Number(btn.dataset.mentionIndex)); });
    return hide;
  }
  function render() {
    return `<section id="groupChat" class="dm-layout group-chat">
      <aside class="dm-sidebar"><h3>Nhóm công việc</h3><button type="button" class="btn btn-primary" id="groupNew">+ Tạo nhóm</button>
      <form id="groupCreate" class="hidden"><label>Tên nhóm<input class="input" name="name" required maxlength="120"></label>
        <label>Công việc liên quan<select class="select" name="task"><option value="">Không liên kết</option>
        ${S.getScopedTasks(S.currentUser()).map(t => `<option value="${UI.esc(t.id)}">${UI.esc(t.id + ' · ' + t.title)}</option>`).join('')}</select></label>
        <fieldset><legend>Chọn thành viên</legend>${S.getUsers().filter(u => u.id !== S.currentUser().id && u.status === 'active').map(u => `<label class="group-member-choice"><input type="checkbox" name="member" value="${UI.esc(u.id)}"> ${UI.esc(u.name)}</label>`).join('')}</fieldset>
        <button class="btn btn-primary" type="submit">Tạo nhóm</button> <button class="btn btn-secondary" type="button" id="groupCancel">Hủy</button></form>
      <div id="groupList"></div></aside>
      <div class="dm-main"><header id="groupHeading">Chọn nhóm để trao đổi</header><div id="groupMembers" class="group-members"></div><div id="groupTask" class="group-members"></div>
      <div id="groupMessages" class="dm-messages"></div><div id="groupError" role="status"></div>
      <form id="groupSend"><textarea id="groupInput" maxlength="4000" placeholder="Nhập nội dung trao đổi..." disabled></textarea><button class="btn btn-primary" type="submit" disabled>Gửi</button></form></div></section>`;
  }
  function paint() {
    if (!root()) return;
    const me = S.currentUser();
    if (!me) return;
    window.FUTA.chatTools.refresh(document.getElementById('groupSend'));
    const unread = new Map((window.FUTA.chatUnread?.groups() || []).map(n => [String(n.groupId), n]));
    document.getElementById('groupList').innerHTML = groups.map(g => {
      const item = unread.get(String(g.id)), count = Number(item?.count || 0);
      return `<button type="button" class="dm-member ${String(g.id) === selected ? 'selected' : ''}" data-group-id="${g.id}"><span><strong>${UI.esc(g.name)}</strong><small>${(g.members || []).length} thành viên${g.taskId ? ' · ' + UI.esc(g.taskId) : ''}</small>${item?.mentionId ? '<small class="mention-badge">Đã nhắc bạn</small>' : ''}</span>${count ? `<span class="chat-unread-badge" aria-label="${count} tin chưa đọc">${count > 99 ? '99+' : count}</span>` : ''}</button>`;
    }).join('') || '<p>Chưa có nhóm nào.</p>';
    const group = groups.find(g => String(g.id) === selected);
    document.getElementById('groupHeading').textContent = group ? group.name + (group.taskId ? ' · ' + group.taskId : '') : 'Chọn nhóm để trao đổi';
    document.getElementById('groupMembers').innerHTML = group ? (group.members || []).map(id => `<span class="chat-member-chip">${window.FUTA.chatProfile.avatar(id)}<button type="button" data-chat-profile="${UI.esc(id)}">${UI.esc(S.getUser(id)?.name || id)}</button></span>`).join('') : '';
    const task = group?.taskId && S.getScopedTasks(me).find(t => t.id === group.taskId);
    document.getElementById('groupTask').innerHTML = (task ? `<button class="btn btn-sm btn-secondary" data-action="open-task" data-task-id="${UI.esc(task.id)}">Xem công việc ${UI.esc(task.id)}</button>` : '') + (group?.createdBy === me.id ? `<button type="button" class="btn btn-sm btn-secondary" data-rename-group>Đổi tên nhóm</button> <button type="button" class="btn btn-sm btn-danger-soft" data-dissolve-group="${group.id}">Giải tán nhóm</button>` : '');
    document.getElementById('groupInput').disabled = !group;
    document.querySelector('#groupSend [type=submit]').disabled = !group;
    document.getElementById('groupError').textContent = error;
    const next = JSON.stringify([selected, messages]);
    if (next !== signature) {
      const box = document.getElementById('groupMessages');
      const bottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.innerHTML = messages.map(m => `<div class="dm-bubble ${m.senderId === me.id ? 'mine' : ''}"><div class="chat-member-chip">${window.FUTA.chatProfile.avatar(m.senderId)}<button type="button" data-chat-profile="${UI.esc(m.senderId)}">${UI.esc(S.getUser(m.senderId)?.name || 'Thành viên')}</button></div>${window.FUTA.chatTools.message(m, 'group', me.id)}<small>${UI.esc(S.formatDateTime(m.time))}</small></div>`).join('') || '<p>Chưa có tin nhắn.</p>';
      window.FUTA.chatTools.hydrateImages(box);
      if (bottom || !signature) box.scrollTop = box.scrollHeight;
      signature = next;
    }
  }
  async function sync() {
    if (!root() || !S.currentUser() || document.visibilityState !== 'visible' || busy) return;
    const requested = selected, user = S.currentUser().id;
    busy = true;
    try {
      const result = await S.syncGroupChat(requested);
      if (S.currentUser()?.id !== user) return;
      groups = result.groups || [];
      if (selected && !groups.some(g => String(g.id) === selected)) { selected = null; messages = []; }
      if (requested === selected) messages = result.messages || [];
      error = '';
    } catch (err) {
      error = err.code === 'PGRST202' ? 'Hãy chạy các SQL của chat nhóm và chat_tools.sql trên Supabase.' : (err.message || 'Không tải được nhóm.');
    } finally { busy = false; paint(); if (root()) document.dispatchEvent(new Event('fhs-chat-visible')); if (requested !== selected) sync(); }
  }
  function mount() {
    const id = S.currentUser()?.id;
    if (owner !== id) { owner = id; selected = null; groups = []; messages = []; drafts.clear(); error = ''; }
    signature = '';
    const el = root(), form = el.querySelector('#groupCreate'), input = el.querySelector('#groupInput');
    window.FUTA.chatTools.mount(el.querySelector('#groupSend'), 'group', () => selected);
    const hideMentions = mountMentions(input);
    input.value = drafts.get(selected) || '';
    input.addEventListener('input', () => { if (selected) drafts.set(selected, input.value); });
    el.querySelector('#groupNew').onclick = () => form.classList.toggle('hidden');
    el.querySelector('#groupCancel').onclick = () => { form.reset(); form.classList.add('hidden'); };
    el.addEventListener('click', e => {
      if (e.target.closest('[data-rename-group]')) {
        const group = groups.find(g => String(g.id) === selected);
        if (!group) return;
        const name = prompt('Nhập tên nhóm mới (tối đa 120 ký tự)', group.name)?.trim();
        if (!name || name === group.name) return;
        if (name.length > 120) { error = 'Tên nhóm tối đa 120 ký tự.'; paint(); return; }
        S.renameGroup(group.id, name).then(() => sync()).catch(err => { error = err.code === 'PGRST202' ? 'Hãy chạy group_rename.sql trên Supabase.' : err.message; paint(); });
        return;
      }
      const btn = e.target.closest('[data-group-id]');
      if (!btn) return;
      selected = btn.dataset.groupId; messages = []; signature = ''; error = '';
      hideMentions();
      input.value = drafts.get(selected) || ''; paint(); sync();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(form), members = fd.getAll('member');
      if (!members.length) { error = 'Hãy chọn ít nhất một thành viên.'; paint(); return; }
      const button = form.querySelector('[type=submit]'); button.disabled = true;
      try {
        const result = await S.createGroupChat(fd.get('name'), members, fd.get('task'));
        selected = String(result.id); messages = []; signature = ''; input.value = '';
        form.reset(); form.classList.add('hidden'); await sync();
      } catch (err) { error = err.message; paint(); }
      finally { button.disabled = false; }
    });
    el.querySelector('#groupSend').addEventListener('submit', async e => {
      e.preventDefault();
      const target = selected, body = input.value.trim();
      if (!target || !body) return;
      const button = el.querySelector('#groupSend [type=submit]'); button.disabled = true;
      try {
        await S.sendGroupChat(target, body);
        if (drafts.get(target)?.trim() === body) drafts.delete(target);
        if (selected === target && input.value.trim() === body) input.value = '';
        await sync();
      } catch (err) { error = err.message; paint(); }
      finally { button.disabled = false; }
    });
    paint(); sync();
  }
  setInterval(sync, 15000);
  document.addEventListener('fhs-chat-refresh', sync);
  document.addEventListener('fhs-unread-change', paint);
  function select(groupId) {
    if (!root()) return;
    selected = String(groupId); messages = []; signature = ''; error = '';
    document.getElementById('groupInput').value = drafts.get(selected) || ''; paint(); sync();
  }
  function openConversation() {
    if (!root() || document.visibilityState !== 'visible' || !selected) return null;
    const me = S.currentUser()?.id;
    const through = Math.max(0, ...messages.filter(m => m.senderId !== me && !m.recalled).map(m => Number(m.id)));
    return { group: selected, through };
  }
  window.FUTA.groupChat = { render, mount, select, openConversation };
})();
