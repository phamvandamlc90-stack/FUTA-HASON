(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  const drafts = new Map();
  const emojis = { like:'👍', heart:'❤️', angry:'😡' };
  let sending = false, activeMention = null, choices = [], choiceIndex = 0;
  const key = id => (S.currentUser()?.id || '') + ':' + id;
  const idOf = (c,i) => c.id || 'legacy_' + i;
  const normalize = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
  function participants(task) {
    const related = [task];
    if (task.projectId) related.push(...S.getScopedTasks(S.currentUser()).filter(t => t.projectId === task.projectId && t.id !== task.id));
    const ids = related.flatMap(t => [t.assignerId,t.assigneeId,t.reviewerId,...(t.collaboratorIds || [])]);
    if (task.projectId) ids.push(S.getProject(task.projectId)?.ownerId);
    return [...new Set(ids.filter(Boolean))].map(id => S.getUser(id)).filter(Boolean);
  }
  function bodyHtml(c) {
    const names = (c.mentionIds || []).map(id => S.getUser(id)).filter(Boolean).map(u => '@' + u.name).sort((a,b) => b.length-a.length);
    const text = String(c.text || '');
    let html = '', pos = 0;
    while (pos < text.length) {
      const at = text.indexOf('@',pos);
      if (at < 0) { html += UI.esc(text.slice(pos)); break; }
      html += UI.esc(text.slice(pos,at));
      const name = names.find(n => text.slice(at,at+n.length) === n);
      if (name) { html += '<strong class="task-chat-mention">' + UI.esc(name) + '</strong>'; pos = at+name.length; }
      else { html += '@'; pos = at+1; }
    }
    return html;
  }
  function messages(task, me) {
    return (task.comments || []).map((c,i) => {
      const id = idOf(c,i), sender = S.getUser(c.userId), original = (task.comments || []).find((x,j) => idOf(x,j) === c.replyId);
      const quote = original ? `<button type="button" class="chat-reply-quote" data-task-chat-jump="${UI.esc(c.replyId)}"><strong>${UI.esc(S.getUser(original.userId)?.name || 'Tin gốc')}</strong><span>${UI.esc(String(original.text || '').slice(0,180))}</span></button>` : '';
      const counts = Object.entries(emojis).filter(([type]) => (c.reactions?.[type] || []).length).map(([type,emoji]) => {
        const ids=c.reactions[type], names=ids.map(id=>S.getUser(id)?.name || id).join(', ');
        return `<span class="task-reaction-count" title="${UI.esc(names)}">${emoji} ${ids.length}</span>`;
      }).join('');
      const reactions = Object.entries(emojis).map(([type,emoji]) => {
        const ids=c.reactions?.[type] || [], names=ids.map(id=>S.getUser(id)?.name || id).join(', ');
        const label=type==='like'?'Thích':type==='heart'?'Thả tim':'Tức giận';
        return `<button type="button" class="task-reaction-pick ${ids.includes(me.id)?'chosen':''}" data-task-react="${type}" aria-label="${label}" title="${UI.esc(names || label)}">${emoji}</button>`;
      }).join('');
      return `<div class="chat-msg ${c.userId === me.id ? 'mine' : ''} ${c.type === 'directive' ? 'directive' : ''}" data-task-message="${UI.esc(id)}">
        ${UI.avatarHtml(c.userId,'avatar-sm')}<div class="chat-bubble"><div class="chat-msg-head"><span class="chat-sender">${UI.esc(sender?.name || 'Hệ thống')}</span>
        ${c.type === 'directive' ? '<span class="badge">Chỉ đạo</span>' : ''}<span class="chat-time">${UI.esc(S.formatDateTime(c.time))}</span></div>
        ${quote}<div class="task-chat-body">${bodyHtml(c)}</div>
                <div class="task-chat-reaction-counts">${counts}</div>
        <div class="task-chat-actions"><button type="button" class="task-reply-pill" data-task-reply="${UI.esc(id)}">↩ Trả lời</button>
          <div class="task-reaction-wrap"><button type="button" class="task-reaction-toggle" data-task-reaction-toggle aria-label="Chọn cảm xúc" aria-expanded="false">☺</button>
          <div class="task-reaction-picker" aria-label="Chọn cảm xúc">${reactions}</div></div></div></div></div>`;
    }).join('');
  }
  function draft(id) {
    if (!drafts.has(key(id))) drafts.set(key(id), { text:'', directive:S.currentUser()?.tier === 1, reply:null, mentions:[] });
    return drafts.get(key(id));
  }
  function taskFor(form) { return S.getScopedTasks(S.currentUser()).find(t => t.id === form.dataset.taskId); }
  function decorate(form) {
    const d = draft(form.dataset.taskId), input = form.elements.message;
    input.value = d.text; form.elements.isDirective.checked = d.directive;
    const preview = document.createElement('div'); preview.className = 'task-chat-preview hidden';
    const menu = document.createElement('div'); menu.className = 'task-chat-mentions hidden'; menu.setAttribute('role','listbox');
    form.prepend(preview); form.append(menu);
    const tools=document.createElement('div'); tools.className='task-compact-tools'; tools.innerHTML='<button type="button" data-task-tools aria-expanded="false" title="Công cụ chat">＋</button><span hidden><button type="button" data-task-insert="@">Nhắc tên</button><button type="button" data-task-insert="👍">👍</button><button type="button" data-task-insert="❤️">❤️</button><button type="button" data-task-insert="😡">😡</button></span>';
    form.insertBefore(tools,form.firstChild);
    previewReply(form);
  }
  function previewReply(form) {
    const d = draft(form.dataset.taskId), box = form.querySelector('.task-chat-preview'), task = taskFor(form);
    if (!box || !task) return;
    const c = (task.comments || []).find((x,i) => idOf(x,i) === d.reply);
    box.classList.toggle('hidden', !c);
    box.innerHTML = c ? `<span><strong>Trả lời ${UI.esc(S.getUser(c.userId)?.name || 'tin nhắn')}</strong><small>${UI.esc(String(c.text || '').slice(0,180))}</small></span><button type="button" data-task-cancel-reply aria-label="Hủy trả lời">×</button>` : '';
  }
  function render(main, uiState, views) {
    const template = document.createElement('template'); template.innerHTML = views.renderChat(uiState);
    const nextForm = template.content.querySelector('[data-action="send-hub-chat"]'), oldForm = main.querySelector('[data-action="send-hub-chat"]');
    if (!nextForm || !oldForm || nextForm.dataset.taskId !== oldForm.dataset.taskId || oldForm.dataset.owner !== (S.currentUser()?.id || '')) {
      main.replaceChildren(template.content);
      const form = main.querySelector('[data-action="send-hub-chat"]');
      if (form) { form.dataset.owner = S.currentUser()?.id || ''; decorate(form); }
      const box = main.querySelector('#chatHubMessages'); if (box) box.scrollTop = box.scrollHeight;
      return;
    }
    for (const selector of ['.chat-thread-list','.chat-hub-header','#chatHubMessages']) {
      const old = main.querySelector(selector), next = template.content.querySelector(selector);
      if (!old || !next || old.innerHTML === next.innerHTML) continue;
      const top = old.scrollTop, bottom = old.scrollHeight - top - old.clientHeight < 60;
      old.innerHTML = next.innerHTML;
      if (selector === '#chatHubMessages') old.scrollTop = bottom ? old.scrollHeight : top;
    }
  }
  function hideMenu(form) {
    form.querySelector('.task-chat-mentions')?.classList.add('hidden');
    activeMention = null; choices = [];
  }
  function suggest(form) {
    const input = form.elements.message, task = taskFor(form), menu = form.querySelector('.task-chat-mentions');
    if (!task || !menu) return;
    const end = input.selectionStart, match = input.value.slice(0,end).match(/(?:^|\s)@([^@\n]{0,60})$/);
    if (!match) { hideMenu(form); return; }
    const query = normalize(match[1]);
    choices = participants(task).filter(u => u.id !== S.currentUser()?.id && normalize(u.name).includes(query)).slice(0,8);
    if (!choices.length) { hideMenu(form); return; }
    activeMention = { form, start:end-match[1].length-1, end }; choiceIndex = 0;
    drawMenu(menu);
  }
  function drawMenu(menu) {
    menu.innerHTML = choices.map((u,i) => `<button type="button" role="option" aria-selected="${i === choiceIndex}" data-task-mention="${i}">${UI.esc(u.name)} <small>${UI.esc(S.getDept(u.deptId).name)}</small></button>`).join('');
    menu.classList.remove('hidden');
  }
  function choose(i) {
    if (!activeMention || !choices[i]) return;
    const { form,start,end } = activeMention, input = form.elements.message, u = choices[i], d = draft(form.dataset.taskId);
    input.setRangeText('@' + u.name + ' ',start,end,'end');
    d.mentions = [...new Set([...d.mentions,u.id])]; input.focus();
    input.dispatchEvent(new Event('input',{ bubbles:true })); hideMenu(form);
  }
  document.addEventListener('input', e => {
    const form = e.target.closest('[data-action="send-hub-chat"]'); if (!form) return;
    const d = draft(form.dataset.taskId);
    d.text = form.elements.message.value; d.directive = form.elements.isDirective.checked;
    if (e.target === form.elements.message) suggest(form);
  });
  document.addEventListener('change', e => {
    const form = e.target.closest('[data-action="send-hub-chat"]'); if (form) draft(form.dataset.taskId).directive = form.elements.isDirective.checked;
  });
  document.addEventListener('keydown', e => {
    const form = e.target.closest('[data-action="send-hub-chat"]'); if (!form || e.isComposing || e.keyCode === 229) return;
    if (activeMention?.form === form && choices.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); choiceIndex = (choiceIndex + (e.key === 'ArrowDown' ? 1 : choices.length-1)) % choices.length;
        drawMenu(form.querySelector('.task-chat-mentions')); return;
      }
      if (e.key === 'Enter' && !e.altKey && !e.shiftKey) { e.preventDefault(); choose(choiceIndex); return; }
      if (e.key === 'Escape') { hideMenu(form); return; }
    }
    if (e.target === form.elements.message && e.key === 'Enter' && !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); if (!e.repeat) form.requestSubmit();
    } else if (e.target === form.elements.message && e.key === 'Enter' && e.altKey) {
      e.preventDefault(); const input = e.target; input.setRangeText('\n',input.selectionStart,input.selectionEnd,'end'); input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  });
  document.addEventListener('click', async e => {
    const toggle=e.target.closest('[data-task-reaction-toggle]');
    document.querySelectorAll('.task-reaction-wrap.is-open').forEach(w=>{
      if(!toggle || !w.contains(toggle)) { w.classList.remove('is-open'); w.querySelector('[data-task-reaction-toggle]')?.setAttribute('aria-expanded','false'); }
    });
    if(toggle) {
      const wrap=toggle.closest('.task-reaction-wrap'), open=wrap.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded',String(open)); return;
    }
    const tools=e.target.closest('[data-task-tools]'), insert=e.target.closest('[data-task-insert]');
    if(tools) { const panel=tools.nextElementSibling; panel.hidden=!panel.hidden; tools.setAttribute('aria-expanded',String(!panel.hidden)); return; }
    if(insert) { const f=insert.closest('form'), input=f.elements.message; input.setRangeText(insert.dataset.taskInsert==='@'?'@':insert.dataset.taskInsert,input.selectionStart,input.selectionEnd,'end'); input.focus(); input.dispatchEvent(new Event('input',{bubbles:true})); return; }
    const mention = e.target.closest('[data-task-mention]'), reply = e.target.closest('[data-task-reply]'), cancel = e.target.closest('[data-task-cancel-reply]');
    const jump = e.target.closest('[data-task-chat-jump]'), react = e.target.closest('[data-task-react]');
    const form = document.querySelector('[data-action="send-hub-chat"]'); if (!form) return;
    if (mention) { choose(Number(mention.dataset.taskMention)); return; }
    if (reply || cancel) {
      draft(form.dataset.taskId).reply = reply ? reply.dataset.taskReply : null;
      previewReply(form); form.elements.message.focus(); return;
    }
    if (jump) {
      const node = Array.from(document.querySelectorAll('[data-task-message]')).find(n => n.dataset.taskMessage === jump.dataset.taskChatJump);
      if (node) { node.scrollIntoView({block:'center',behavior:'smooth'}); node.classList.add('chat-jump-highlight'); setTimeout(() => node.classList.remove('chat-jump-highlight'),2200); }
      return;
    }
    if (react) {
      const id = react.closest('[data-task-message]')?.dataset.taskMessage; if (!id) return;
      react.disabled = true;
      try { await S.reactTaskChat(form.dataset.taskId,id,react.dataset.taskReact); }
      catch (err) { alert(err.message || 'Không lưu được cảm xúc.'); }
      finally { if (react.isConnected) react.disabled = false; }
      return;
    }
    if (!form.contains(e.target)) hideMenu(form);
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('.task-reaction-wrap.is-open').forEach(w=>{ w.classList.remove('is-open'); w.querySelector('button')?.setAttribute('aria-expanded','false'); }); });
  document.addEventListener('pointerdown',e=>{ if(e.pointerType==='touch') { document.querySelectorAll('.chat-hub .chat-msg.is-touched').forEach(n=>n.classList.remove('is-touched')); e.target.closest('.chat-hub .chat-msg')?.classList.add('is-touched'); } });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('[data-action="send-hub-chat"]'); if (!form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const id = form.dataset.taskId, d = draft(id), text = form.elements.message.value.trim(), task = taskFor(form);
    if (!text || !task || sending) return;
    const mentionIds = participants(task).filter(u => text.includes('@' + u.name)).map(u => u.id);
    sending = true; const button = form.querySelector('[type=submit]'); button.disabled = true;
    try {
      await S.sendTaskChat(id,text,form.elements.isDirective.checked,d.reply,mentionIds);
      if (d.text.trim() === text) { d.text = ''; d.reply = null; d.mentions = []; }
      const current = document.querySelector('[data-action="send-hub-chat"]');
      if (current?.dataset.taskId === id && current.dataset.owner === S.currentUser()?.id) {
        if (current.elements.message.value.trim() === text) current.elements.message.value = '';
        hideMenu(current); previewReply(current); current.elements.message.focus();
        const box = document.getElementById('chatHubMessages'); if (box) box.scrollTop = box.scrollHeight;
      }
    } catch (err) { alert(err.message || 'Không gửi được tin nhắn.'); }
    finally { sending = false; if (button.isConnected) button.disabled = false; }
  },true);
  window.FUTA.taskChat = { messages, render };
})();