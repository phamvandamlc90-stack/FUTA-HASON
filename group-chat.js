(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  let selected = null, groups = [], messages = [], busy = false, owner = null, error = '', signature = '';
  const drafts = new Map();
  const root = () => document.getElementById('groupChat');
  function mentionBody(body, group) {
    const names = (group?.members || []).map(id => S.getUser(id)).filter(Boolean)
      .map(u => ({ text: '@' + u.name, id: u.id })).sort((a,b) => b.text.length - a.text.length);
    names.push({ text: '@All', all: true });
    const text = String(body || ''); let html = '', pos = 0;
    while (pos < text.length) {
      const at = text.indexOf('@', pos);
      if (at < 0) { html += UI.esc(text.slice(pos)); break; }
      html += UI.esc(text.slice(pos, at));
      const hit = (at === 0 || /\s/.test(text[at-1])) && names.find(n =>
        text.slice(at, at+n.text.length).toLocaleLowerCase('vi') === n.text.toLocaleLowerCase('vi') &&
        (at+n.text.length === text.length || /[\s.,!?;:]/.test(text[at+n.text.length])));
      if (!hit) { html += '@'; pos = at+1; continue; }
      html += `<button type="button" class="chat-mention-link" ${hit.all ? 'data-mention-all' : `data-chat-profile="${UI.esc(hit.id)}"`}>${UI.esc(text.slice(at, at+hit.text.length))}</button>`;
      pos = at+hit.text.length;
    }
    return html;
  }
  function showAll(group) {
    if (!group) return;
    const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
    const me = S.currentUser(), members = (group.members || []).map(id => S.getUser(id)).filter(Boolean);
    overlay.innerHTML = `<div class="chat-profile-card group-roster-v42" role="dialog" aria-modal="true" aria-label="Thành viên nhóm">
      <button type="button" class="chat-profile-close" aria-label="Đóng">×</button>
      <div class="roster-heading"><span class="roster-icon">👥</span><div><h3>Thành viên nhóm</h3><p>${UI.esc(group.name)} · ${members.length} người</p></div></div>
      <input type="search" class="input roster-search" aria-label="Tìm thành viên" placeholder="Tìm tên, điện thoại, bộ phận...">
      <div class="group-roster-list">${members.map(u => `<div class="group-roster-row" data-roster-search="${UI.esc([u.name,u.phone,S.getDept(u.deptId).name].join(' '))}">${window.FUTA.chatProfile.avatar(u.id)}
        <button type="button" class="group-roster-person" data-all-profile="${UI.esc(u.id)}"><strong>${UI.esc(u.name)}</strong><small class="roster-dept">Bộ phận · ${UI.esc(S.getDept(u.deptId).name)}</small><small class="roster-phone">Điện thoại · ${UI.esc(u.phone || "Chưa cập nhật")}</small></button>
        ${group.createdBy === me?.id && u.id !== me.id ? `<button type="button" class="group-kick" data-roster-kick="${UI.esc(u.id)}" aria-label="Mời ra khỏi nhóm">×</button>` : ''}</div>`).join('')}</div>
      <p class="roster-empty" hidden>Không tìm thấy thành viên.</p><div class="chat-profile-error" role="status"></div></div>`;
    const close = () => { overlay.remove(); document.removeEventListener('keydown',key); };
    const key = e => { if(e.key === 'Escape') close(); };
    overlay.querySelector('.roster-search').oninput = e => {
      const rows = [...overlay.querySelectorAll('[data-roster-search]')]; let count=0;
      rows.forEach(row=>{ const match=window.FUTA.directory.matches(e.target.value,[row.dataset.rosterSearch]); row.hidden=!match; if(match) count++; });
      overlay.querySelector('.roster-empty').hidden=count>0;
    };
    overlay.onclick = async e => {
      const btn=e.target.closest('[data-all-profile]'), kick=e.target.closest('[data-roster-kick]');
      if(btn) { close(); window.FUTA.chatProfile.show(btn.dataset.allProfile); }
      else if(kick) {
        const id=kick.dataset.rosterKick;
        if(!confirm('Mời '+(S.getUser(id)?.name || id)+' ra khỏi nhóm?')) return;
        kick.disabled=true;
        try { await S.kickGroupMember(group.id,id); close(); await sync(); }
        catch(err) { overlay.querySelector('.chat-profile-error').textContent=err.message; kick.disabled=false; }
      } else if(e.target===overlay || e.target.closest('.chat-profile-close')) close();
    };
    document.body.append(overlay); document.addEventListener('keydown',key); overlay.querySelector('.roster-search').focus();
  }
  function inviteDialog(group, done) {
    const candidates = S.getUsers().filter(u => u.status === 'active' && !(group.members || []).includes(u.id));
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();
    const overlay = document.createElement('div'); overlay.className = 'chat-profile-overlay';
    overlay.innerHTML = `<form class="chat-profile-card chat-profile-form group-invite-form" role="dialog" aria-modal="true" aria-label="Mời thành viên">
      <h3>Mời thành viên</h3>
      <label for="groupInviteSearch">Tìm thành viên</label>
      <input id="groupInviteSearch" class="input" type="search" placeholder="Tìm theo tên, số điện thoại, bộ phận..." autocomplete="off">
      <div class="group-invite-list">${candidates.map(u => {
        const department = S.getDept(u.deptId).name;
        return `<label class="group-invite-row" data-search="${UI.esc(normalize([u.name, u.phone, department].join(" ")))}" data-phone="${UI.esc(String(u.phone || "").replace(/\D/g, ""))}"><input type="checkbox" name="user" value="${UI.esc(u.id)}"><span><strong>${UI.esc(u.name)}</strong><small>${UI.esc(u.phone || 'Chưa có số điện thoại')} · ${UI.esc(department)}</small></span></label>`;
      }).join('')}</div>
      <div class="group-invite-empty" role="status" ${candidates.length ? 'hidden' : ''}>${candidates.length ? 'Không tìm thấy thành viên phù hợp.' : 'Không còn thành viên để mời.'}</div>
      <div class="group-invite-count" aria-live="polite"></div>
      <div class="chat-profile-error" role="status"></div><div class="chat-profile-form-actions"><button type="button" class="btn btn-secondary" data-cancel>Hủy</button><button type="submit" class="btn btn-primary" ${candidates.length ? '' : 'disabled'}>Mời vào nhóm</button></div></form>`;
    const form = overlay.querySelector('form'), search = form.querySelector('[type=search]');
    const rows = Array.from(form.querySelectorAll('.group-invite-row'));
    const updateCount = () => {
      form.querySelector('.group-invite-count').textContent = 'Đã chọn: ' + form.querySelectorAll('input[name=user]:checked').length;
    };
    search.addEventListener('input', () => {
      const query = normalize(search.value);
      let visible = 0;
      rows.forEach(row => {
        const digits = /^[\d+ () .-]+$/.test(query) ? query.replace(/\D/g, '') : '';
        const matches = row.dataset.search.includes(query) || (digits && row.dataset.phone.includes(digits));
        row.hidden = !matches;
        if (matches) visible++;
      });
      form.querySelector('.group-invite-empty').hidden = visible > 0;
    });
    form.addEventListener('change', updateCount); updateCount();
    const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
    const key = e => { if (e.key === 'Escape') close(); };
    form.querySelector('[data-cancel]').onclick = close;
    overlay.onclick = e => { if (e.target === overlay) close(); };
    form.onsubmit = async e => {
      e.preventDefault(); const users = new FormData(form).getAll('user');
      if (!users.length) { form.querySelector('.chat-profile-error').textContent = 'Chọn ít nhất một người.'; return; }
      const submit = form.querySelector('[type=submit]'); submit.disabled = true;
      try { await S.inviteGroupMembers(group.id, users); close(); done(); }
      catch (err) { form.querySelector('.chat-profile-error').textContent = err.code === 'PGRST202' ? 'Hãy chạy group_leave.sql trên Supabase.' : err.message; submit.disabled = false; }
    };
    document.body.append(overlay); document.addEventListener('keydown', key); search.focus();
  }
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
      <div class="dm-main"><header id="groupHeading">Chọn nhóm để trao đổi</header><input type="file" id="groupPhotoInput" accept="image/jpeg,image/png,image/webp" hidden>
      <div id="groupMessages" class="dm-messages"></div><div id="groupError" role="status"></div>
      <form id="groupSend"><textarea id="groupInput" maxlength="4000" placeholder="Nhập nội dung trao đổi..." disabled></textarea><button class="btn btn-primary" type="submit" disabled>Gửi</button></form></div></section>`;
  }
  function paint() {
    if (!root()) return;
    const me = S.currentUser();
    if (!me) return;
    window.FUTA.chatTools.refresh(document.getElementById('groupSend'));
    const unread = new Map((window.FUTA.chatUnread?.groups() || []).map(n => [String(n.groupId), n]));
    const latest = new Map((window.FUTA.chatUnread?.recentGroups() || []).map(n => [String(n.groupId), Date.parse(n.latestAt) || 0]));
    document.getElementById('groupList').innerHTML = groups.slice().sort((a,b) =>
      (latest.get(String(b.id)) || 0) - (latest.get(String(a.id)) || 0)
    ).map(g => {
      const item = unread.get(String(g.id)), count = Number(item?.count || 0);
      const members = (g.members || []).map(id => S.getUser(id)).filter(Boolean);
      const summary = members.length ? members[0].name + (members.length > 1 ? ' + ' + (members.length - 1) + ' người khác' : '') : 'Chưa có thành viên';
      return `<div class="group-list-entry ${String(g.id) === selected ? 'selected' : ''}"><button type="button" class="dm-member" data-group-id="${UI.esc(g.id)}"><span class="chat-profile-initials group-photo-small">${window.FUTA.chatProfile.portrait({ avatarUrl:g.avatarUrl, name:g.name, initials:g.name.slice(0,2).toUpperCase() })}</span><span><strong>${UI.esc(g.name)}</strong>${item?.mentionId ? '<small class="mention-badge">Đã nhắc bạn</small>' : ''}</span>${count ? `<span class="chat-unread-badge" aria-label="${count} tin chưa đọc">${count > 99 ? '99+' : count}</span>` : ''}</button><button type="button" class="group-list-roster" data-group-roster="${UI.esc(g.id)}" title="Xem danh sách thành viên">${UI.esc(summary)}</button></div>`;
    }).join('') || '<p>Chưa có nhóm nào.</p>';
    const group = groups.find(g => String(g.id) === selected);
    const task = group?.taskId && S.getScopedTasks(me).find(t => t.id === group.taskId);
    const heading = document.getElementById('groupHeading');
    heading.innerHTML = group
      ? `<div class="group-heading-info"><span class="chat-profile-initials group-photo-small">${window.FUTA.chatProfile.portrait({ avatarUrl:group.avatarUrl, name:group.name, initials:group.name.slice(0,2).toUpperCase() })}</span><div><strong>${UI.esc(group.name)}</strong><small>${(group.members || []).length} thành viên${group.taskId ? ' · ' + UI.esc(group.taskId) : ''}</small></div></div>
        <div class="group-heading-actions">
          <button type="button" data-invite-group>Mời thành viên</button>
          <button type="button" data-group-photo>Đổi ảnh nhóm</button>
          ${group.createdBy === me.id ? '<button type="button" data-rename-group>Đổi tên nhóm</button>' : ''}
          <button type="button" data-leave-group>Thoát nhóm</button>
          ${group.createdBy === me.id ? `<button type="button" class="group-action-danger" data-dissolve-group="${UI.esc(group.id)}">Giải tán nhóm</button>` : ''}
          ${task ? `<button type="button" data-action="open-task" data-task-id="${UI.esc(task.id)}">Xem công việc</button>` : ''}
        </div>`
      : '<div class="group-heading-info"><strong>Chọn nhóm để trao đổi</strong></div>';
    document.getElementById('groupInput').disabled = !group;
    document.querySelector('#groupSend [type=submit]').disabled = !group;
    document.getElementById('groupError').textContent = error;
    const next = JSON.stringify([selected, messages]);
    if (next !== signature) {
      const box = document.getElementById('groupMessages');
      const bottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.innerHTML = messages.map(m => m.system ? `<div class="group-system-message">${UI.esc(m.body)} · ${UI.esc(S.formatDateTime(m.time))}</div>` : `<div class="dm-bubble ${m.senderId === me.id ? 'mine' : ''}"><div class="chat-member-chip">${window.FUTA.chatProfile.avatar(m.senderId)}<button type="button" data-chat-profile="${UI.esc(m.senderId)}">${UI.esc(S.getUser(m.senderId)?.name || 'Thành viên')}</button></div>${window.FUTA.chatTools.message(m, 'group', me.id, body => mentionBody(body, group))}<small>${UI.esc(S.formatDateTime(m.time))}</small></div>`).join('') || '<p>Chưa có tin nhắn.</p>';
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
    const photoInput = el.querySelector('#groupPhotoInput');
    photoInput.onchange = async () => {
      const file = photoInput.files[0], target = selected;
      photoInput.value = '';
      if (!file || !target) return;
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024) {
        error = 'Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB.'; paint(); return;
      }
      try {
        const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const size = Math.min(bitmap.width, bitmap.height);
        canvas.getContext('2d').drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 256, 256);
        bitmap.close();
        await S.updateGroupPhoto(target, canvas.toDataURL('image/jpeg', .82));
        error = ''; await sync();
      } catch (err) { error = err.code === 'PGRST202' ? 'Hãy chạy group_photo.sql trên Supabase.' : err.message || 'Không lưu được ảnh.'; paint(); }
    };
    el.addEventListener('click', async e => {
      const group = groups.find(g => String(g.id) === selected);
      const roster = e.target.closest('[data-group-roster]');
      if (roster) { showAll(groups.find(g => String(g.id) === roster.dataset.groupRoster)); return; }
      if (group && e.target.closest('[data-invite-group]')) { inviteDialog(group, sync); return; }
      if (group && e.target.closest('[data-leave-group]')) {
        const note = group.createdBy === S.currentUser().id ? ' Nếu bạn là trưởng nhóm, vai trò sẽ chuyển cho một thành viên còn lại.' : '';
        if (!confirm('Bạn muốn thoát nhóm ' + group.name + '?' + note)) return;
        try {
          await S.leaveGroup(group.id);
          groups = groups.filter(g => String(g.id) !== selected);
          selected = null; messages = []; signature = ''; error = ''; input.value = ''; paint(); await sync();
          window.FUTA.chatUnread?.refresh();
        } catch (err) { error = err.code === 'PGRST202' ? 'Hãy chạy group_leave.sql trên Supabase.' : err.message; paint(); }
        return;
      }
      const kick = e.target.closest('[data-kick-member]');
      if (group && kick) {
        const id = kick.dataset.kickMember, name = S.getUser(id)?.name || id;
        if (!confirm('Mời ' + name + ' ra khỏi nhóm?')) return;
        try { await S.kickGroupMember(group.id, id); error = ''; await sync(); }
        catch (err) { error = err.code === 'PGRST202' ? 'Hãy chạy group_leave.sql trên Supabase.' : err.message; paint(); }
        return;
      }
      if (e.target.closest('[data-group-photo]')) { photoInput.click(); return; }
      if (e.target.closest('[data-mention-all]')) { showAll(groups.find(g => String(g.id) === selected)); return; }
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
