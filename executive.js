(function () {
  const S = window.FUTA.store, UI = window.FUTA.ui;
  let tab = 'kpi', from = '', to = '', dept = 'all', report = '', aiError = '', aiBusy = false, owner = null;
  const esc = UI.esc;
  const day = 86400000;
  const dateValue = s => /^\d{4}-\d{2}-\d{2}/.test(s || '') ? Date.parse(s.slice(0,10) + 'T00:00:00Z') : NaN;
  const today = () => dateValue(S.todayStr());
  const scoped = () => S.currentUser() ? S.getScopedTasks(S.currentUser()) : [];
  function activity(t) {
    const dates = [...(t.history || []), ...(t.comments || [])].map(x => Date.parse(x.time)).filter(Number.isFinite);
    return dates.length ? Math.max(...dates) : dateValue(t.startDate);
  }
  function alerts(tasks) {
    return tasks.filter(t => t.status !== 'completed').flatMap(t => {
      const due = (dateValue(t.dueDate) - today()) / day;
      const last = activity(t), stale = Number.isFinite(last) && (today() - Math.floor(last/day)*day)/day >= 3;
      const reasons = [];
      if (due < 0) reasons.push('Quá hạn');
      else if (due <= 2) reasons.push(due === 0 ? 'Đến hạn hôm nay' : 'Sắp đến hạn');
      if (stale) reasons.push('Chưa cập nhật 3 ngày');
      return reasons.length ? [{ task: t, reasons, due }] : [];
    }).sort((a,b) => (Number.isFinite(a.due) ? a.due : Infinity) - (Number.isFinite(b.due) ? b.due : Infinity));
  }
  function filtered() {
    return scoped().filter(t => (dept === 'all' || t.deptId === dept) &&
      (!from || t.dueDate >= from) && (!to || t.dueDate <= to));
  }
  function metrics(list) {
    const done = list.filter(t => t.status === 'completed');
    const dated = done.filter(t => t.completedAt && t.dueDate);
    const onTime = dated.filter(t => t.completedAt <= t.dueDate).length;
    return { total: list.length, done: done.length, rate: list.length ? Math.round(done.length/list.length*100) : 0,
      onTime: dated.length ? Math.round(onTime/dated.length*100) + '%' : '—',
      overdue: list.filter(t => S.isTaskOverdue(t)).length };
  }
  function directives(list) {
    return list.flatMap(t => (t.comments || []).filter(c => c.type === 'directive').map(c => ({ t, c })))
      .sort((a,b) => Date.parse(b.c.time) - Date.parse(a.c.time));
  }
  function summary(list) {
    const m = metrics(list), risks = alerts(list);
    const done = list.filter(t => t.status === 'completed').slice().sort((a,b) => (b.completedAt || '').localeCompare(a.completedAt || '')).slice(0,5);
    const pending = list.filter(t => t.status === 'pending_review');
    const lines = [`Tổng quan: ${m.total} công việc, ${m.done} hoàn thành (${m.rate}%), ${m.overdue} quá hạn.`,
      'Công việc hoàn thành nổi bật',
      ...(done.length ? done.map(t => `• ${t.id} · ${t.title}`) : ['• Chưa có công việc hoàn thành trong phạm vi.']),
      'Tồn đọng và cảnh báo',
      ...(risks.length ? risks.slice(0,8).map(a => `• ${a.task.id} · ${a.task.title} — ${a.reasons.join(', ')}`) : ['• Không có cảnh báo theo ngưỡng hiện tại.']),
      'Đề xuất xử lý',
      `• Ưu tiên rà soát ${m.overdue} công việc quá hạn.`,
      `• Kiểm tra ${pending.length} công việc chờ nghiệm thu.`,
      '• Liên hệ người phụ trách các việc chưa cập nhật để xác nhận tiến độ.'];
    return lines.join('\n');
  }
  function table(rows) {
    return `<div class="exec-table-wrap"><table class="exec-table exec-kpi-table"><colgroup><col><col><col><col><col><col></colgroup><thead><tr><th>Đối tượng</th><th>Tổng</th><th>Hoàn thành</th><th>Tỷ lệ hoàn thành</th><th>Đúng hạn</th><th>Quá hạn</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.m.total}</td><td>${r.m.done}</td><td>${r.m.rate}%</td><td>${r.m.onTime}</td><td>${r.m.overdue}</td></tr>`).join('') || '<tr><td colspan="6">Chưa có dữ liệu</td></tr>'}</tbody></table></div>`;
  }
  function render() {
    const list = filtered(), m = metrics(list), risks = alerts(list);
    let content = '';
    if (tab === 'kpi') {
      const departments = [...new Set(list.map(t => t.deptId))].map(id => ({ name: S.getDept(id).name, m: metrics(list.filter(t => t.deptId === id)) }));
      const people = [...new Set(list.map(t => t.assigneeId))].map(id => ({ name: S.getUser(id)?.name || id, m: metrics(list.filter(t => t.assigneeId === id)) }));
      content = `<h3>KPI phòng ban</h3>${table(departments)}<h3>KPI cá nhân</h3>${table(people)}<p class="muted">Tỷ lệ đúng hạn tính trên việc đã hoàn thành có ngày hoàn thành và hạn. Bộ lọc theo hạn công việc.</p>`;
    } else if (tab === 'directives') {
      content = `<h3>Nhật ký chỉ đạo</h3>${S.currentUser()?.tier === 1 ? `<form id="execDirective" class="exec-form"><label>Công việc<select name="task" class="select" required><option value="">Chọn công việc</option>${list.map(t => `<option value="${esc(t.id)}">${esc(t.id + ' · ' + t.title)}</option>`).join('')}</select></label>
        <label>Nội dung chỉ đạo<textarea class="textarea" name="text" required maxlength="4000"></textarea></label><button class="btn btn-primary" type="submit">Lưu chỉ đạo</button></form>` : ''}
        ${directives(list).map(({t,c}) => `<article class="exec-item"><strong>${esc(t.id + ' · ' + t.title)}</strong><p>${esc(c.text)}</p><small>${esc(S.getUser(c.userId)?.name || 'Thành viên')} · ${esc(S.formatDateTime(c.time))}</small></article>`).join('') || '<p>Chưa có chỉ đạo trong phạm vi.</p>'}
        <h3>Lịch sử thay đổi</h3>${list.flatMap(t => (t.history || []).map(h => ({ t,h }))).sort((a,b) => Date.parse(b.h.time)-Date.parse(a.h.time)).slice(0,100).map(({t,h}) => `<article class="exec-item"><strong>${esc(t.id)}</strong> · ${esc(h.text)}<small>${esc(S.formatDateTime(h.time))}</small></article>`).join('') || '<p>Chưa có lịch sử.</p>'}`;
    } else if (tab === 'alerts') {
      content = `<h3>Cảnh báo công việc</h3><p class="muted">Sắp hạn trong 2 ngày, quá hạn hoặc chưa có cập nhật trong 3 ngày.</p>
        ${risks.map(a => `<article class="exec-item"><strong>${esc(a.task.id + ' · ' + a.task.title)}</strong><p>${esc(a.reasons.join(' · '))}</p><small>Hạn ${esc(a.task.dueDate)} · ${esc(S.getUser(a.task.assigneeId)?.name || '')}</small>
        <button class="btn btn-sm btn-secondary" data-action="open-task" data-task-id="${esc(a.task.id)}">Xem việc</button></article>`).join('') || '<p>Không có cảnh báo.</p>'}`;
    } else {
      content = `<h3>Tổng hợp báo cáo</h3><p class="muted">Báo cáo theo quy tắc có sẵn. Nút AI gửi tên, mã, hạn và tiến độ công việc đang lọc đến dịch vụ AI khi bạn bấm.</p>
        <button type="button" class="btn btn-secondary" data-exec-generate>Tạo báo cáo nhanh</button>
        <button type="button" class="btn btn-primary" data-exec-ai ${aiBusy ? 'disabled' : ''}>${aiBusy ? 'Đang tổng hợp...' : 'Tổng hợp bằng AI'}</button>
        ${aiError ? `<p class="chat-profile-error">${esc(aiError)}</p>` : ''}
        ${report ? `<pre class="exec-report">${esc(report)}</pre><button class="btn btn-secondary" data-exec-copy>Sao chép báo cáo</button>` : ''}`;
    }
    return `<section id="executivePanel" class="exec-panel"><div class="exec-tabs">${[['kpi','KPI'],['directives','Nhật ký chỉ đạo'],['alerts','Cảnh báo'],['report','Tổng hợp báo cáo']].map(([id,name]) => `<button type="button" class="btn ${tab === id ? 'btn-primary' : 'btn-secondary'}" data-exec-tab="${id}">${name}</button>`).join('')}</div>
      <div class="exec-filters"><label>Phòng ban<select class="select" data-exec-dept><option value="all">Tất cả</option>${S.getDepartments().map(d => `<option value="${esc(d.id)}" ${dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
      <label>Từ hạn<input type="date" class="input" data-exec-from value="${esc(from)}"></label><label>Đến hạn<input type="date" class="input" data-exec-to value="${esc(to)}"></label></div>
      <div class="exec-content">${content}</div></section>`;
  }
  function repaint() { const panel = document.getElementById('executivePanel'); if (panel) panel.outerHTML = render(); }
  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-exec-tab], [data-exec-generate], [data-exec-copy], [data-exec-ai]');
    if (!btn) return;
    if (btn.dataset.execTab) { tab = btn.dataset.execTab; report = ''; aiError = ''; repaint(); }
    else if (btn.hasAttribute('data-exec-generate')) { report = summary(filtered()); repaint(); }
    else if (btn.hasAttribute('data-exec-ai')) {
      const cfg = window.FUTA.config, ids = filtered().map(t => t.id);
      const requestOwner = S.currentUser()?.id;
      if (!ids.length || ids.length > 100) { aiError = 'Chọn từ 1 đến 100 công việc bằng bộ lọc.'; repaint(); return; }
      if (aiBusy) return;
      aiBusy = true; aiError = ''; repaint();
      try {
        const headers = { apikey: cfg.SUPABASE_KEY, 'Content-Type': 'application/json' };
        if (cfg.SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + cfg.SUPABASE_KEY;
        const response = await fetch(cfg.SUPABASE_URL + '/functions/v1/executive-report', {
          method: 'POST', headers, body: JSON.stringify({ token: S.getState().sessionToken, ids })
        });
        const data = await response.json();
        if (!response.ok || !data.report) throw new Error(data.error || 'Chưa kết nối được dịch vụ AI.');
        if (S.currentUser()?.id === requestOwner) report = data.report;
      } catch (err) { aiError = err.message || 'Chưa kết nối được dịch vụ AI.'; }
      finally { aiBusy = false; repaint(); }
    }
    else if (btn.hasAttribute('data-exec-copy')) {
      try { await navigator.clipboard.writeText(report); btn.textContent = 'Đã sao chép'; }
      catch (_) { btn.textContent = 'Hãy chọn và sao chép văn bản'; }
    }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.matches('[data-exec-dept]')) dept = el.value;
    else if (el.matches('[data-exec-from]')) from = el.value;
    else if (el.matches('[data-exec-to]')) to = el.value;
    else return;
    report = ''; aiError = ''; repaint();
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'execDirective') return;
    e.preventDefault(); const data = new FormData(e.target);
    const id = data.get('task'), text = String(data.get('text') || '').trim();
    if (!text || !filtered().some(t => t.id === id) || S.currentUser()?.tier !== 1) return;
    S.sendComment(id, text, 'directive'); repaint();
  });
  function checkAlerts() {
    const id = S.currentUser()?.id;
    if (!id || document.visibilityState !== 'visible') return;
    const storageKey = 'fhs_exec_alerts_' + id + '_' + S.todayStr();
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch (_) {}
    const mine = scoped().filter(t => t.assigneeId === id || (t.collaboratorIds || []).includes(id) || t.reviewerId === id);
    const fresh = [];
    alerts(mine).forEach(a => a.reasons.forEach(reason => {
      const key = a.task.id + ':' + reason;
      if (!seen[key]) { seen[key] = true; fresh.push({ id: a.task.id, reason }); }
    }));
    try { localStorage.setItem(storageKey, JSON.stringify(seen)); } catch (_) {}
    if (fresh.length) document.dispatchEvent(new CustomEvent('fhs-exec-alert', { detail: fresh }));
  }
  setInterval(checkAlerts, 60000);
  S.subscribe(() => {
    const id = S.currentUser()?.id || null;
    if (id !== owner) { owner = id; report = ''; aiError = ''; tab = 'kpi'; from = ''; to = ''; dept = 'all'; }
  });
  S.subscribe(checkAlerts);
  document.addEventListener('visibilitychange', checkAlerts);
  window.FUTA.executive = { render, checkAlerts };
})();
