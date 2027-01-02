(function () {
  const S=window.FUTA.store, UI=window.FUTA.ui;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase().trim();
  const matches=(q,s)=>norm(q).split(/\s+/).every(w=>norm(s).includes(w));
  function html(users, selected) {
    const groups=new Map();
    users.forEach(u=>{
      const id=u.deptId || '';
      if(!groups.has(id)) groups.set(id,{id,name:S.getDept(id).name || 'Chưa phân phòng',users:[]});
      groups.get(id).users.push(u);
    });
    const list=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'vi'));
    return `<div class="collab-picker" data-collab-picker>
      <input type="search" class="input" data-collab-search aria-label="Tìm người phối hợp" placeholder="Tìm tên người phối hợp..." autocomplete="off">
      <div class="collab-depts" aria-label="Lọc phòng ban"><button type="button" data-collab-dept="" aria-pressed="true">Tất cả</button>
      ${list.map(g=>`<button type="button" data-collab-dept="${UI.esc(g.id)}" aria-pressed="false">${UI.esc(g.name)}</button>`).join('')}</div>
      <div class="collab-groups">${list.map(g=>`<section data-collab-group="${UI.esc(g.id)}"><strong>${UI.esc(g.name)}</strong>
        <div class="collab-people">${g.users.slice().sort((a,b)=>a.name.localeCompare(b.name,'vi')).map(u=>`
          <label class="collab-person" data-collab-name="${UI.esc(u.name)}"><input type="checkbox" name="collaborators" value="${UI.esc(u.id)}" ${selected.includes(u.id)?'checked':''}> <span>${UI.esc(u.name)}</span></label>`).join('')}</div></section>`).join('')}</div>
      <div class="collab-empty" hidden>Không tìm thấy người phù hợp.</div><small class="collab-count" aria-live="polite">Đã chọn: ${selected.length}</small>
    </div>`;
  }
  function filter(root) {
    const dept=root.dataset.dept || '', query=root.querySelector('[data-collab-search]').value; let count=0;
    root.querySelectorAll('[data-collab-group]').forEach(group=>{
      let visible=0;
      group.querySelectorAll('[data-collab-name]').forEach(row=>{
        const show=(!dept || group.dataset.collabGroup===dept) && matches(query,row.dataset.collabName);
        row.hidden=!show; if(show) visible++;
      });
      group.hidden=!visible; count+=visible;
    });
    root.querySelector('.collab-empty').hidden=count>0;
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-collab-dept]'); if(!btn) return;
    const root=btn.closest('[data-collab-picker]'); root.dataset.dept=btn.dataset.collabDept;
    root.querySelectorAll('[data-collab-dept]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn))); filter(root);
  });
  document.addEventListener('input',e=>{
    const input=e.target;
    if(input.matches('[data-collab-search]')) filter(input.closest('[data-collab-picker]'));
    if(input.matches('[data-person-filter]')) {
      const select=input.closest('.form-group')?.querySelector('select[name="'+input.dataset.personFilter+'"]'); if(!select) return;
      let first=null, count=0;
      Array.from(select.options).forEach(option=>{
        const show=matches(input.value,option.textContent);
        option.hidden=!show; if(show) { if(!first) first=option; count++; }
      });
      if(input.value.trim() && first && select.selectedOptions[0]?.hidden) select.value=first.value;
      input.setCustomValidity(input.value.trim() && !count ? 'Không tìm thấy lựa chọn. Hãy đổi hoặc xóa nội dung tìm kiếm.' : '');
      const status=input.parentElement.querySelector('[data-filter-status]');
      if(status) status.textContent=input.value.trim() ? count+' kết quả' : '';
    }
  });
  document.addEventListener('change',e=>{
    if(e.target.matches('input[name=collaborators]')) {
      const root=e.target.closest('[data-collab-picker]');
      if(root) root.querySelector('.collab-count').textContent='Đã chọn: '+root.querySelectorAll('input:checked').length;
    }
  });
  document.addEventListener('keydown',e=>{
    if(!e.target.matches('[data-person-filter],[data-collab-search]') || e.isComposing) return;
    if(e.key==='Enter') {
      e.preventDefault();
      if(e.target.matches('[data-person-filter]')) e.target.closest('.form-group')?.querySelector('select')?.focus();
    }
  });
  window.FUTA.collaboratorPicker={html};
})();