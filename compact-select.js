(function () {
  let active=null, serial=0;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').trim();
  const matches=(q,s)=>norm(q).split(/\s+/).every(w=>norm(s).includes(w));
  const hints={deptId:'Tìm phòng ban...',projectId:'Tìm mã hoặc tên dự án...',assigneeId:'Tìm người phụ trách...',reviewerId:'Tìm người nghiệm thu...',ownerId:'Tìm người phụ trách...', 'report-dept':'Tìm phòng ban...', 'report-user':'Tìm nhân sự...', 'report-project':'Tìm dự án...', 'org-manager':'Tìm người quản lý...'};
  function close(restore=true) {
    if(!active) return;
    const a=active; active=null;
    a.list.remove(); a.input.setAttribute('aria-expanded','false'); a.input.removeAttribute('aria-activedescendant');
    if(restore && a.input.isConnected) a.input.value=a.select.selectedOptions[0]?.textContent.trim() || '';
  }
  function position(a) {
    if(!a.input.isConnected) { close(false); return; }
    const r=a.input.getBoundingClientRect(), gap=5, below=innerHeight-r.bottom-gap-8, above=r.top-gap-8;
    const up=below<160 && above>below, height=Math.max(70,Math.min(250,up?above:below));
    Object.assign(a.list.style,{left:Math.max(8,r.left)+'px',width:Math.min(r.width,innerWidth-16)+'px',maxHeight:height+'px',
      top:up?'auto':(r.bottom+gap)+'px',bottom:up?(innerHeight-r.top+gap)+'px':'auto'});
  }
  function highlight(a,index) {
    a.index=index;
    a.items.forEach((el,i)=>el.setAttribute('aria-selected',String(i===index)));
    if(a.items[index]) { a.input.setAttribute('aria-activedescendant',a.items[index].id); const item=a.items[index], top=item.offsetTop, bottom=top+item.offsetHeight; if(top<a.list.scrollTop) a.list.scrollTop=top; else if(bottom>a.list.scrollTop+a.list.clientHeight) a.list.scrollTop=bottom-a.list.clientHeight; }
    else a.input.removeAttribute('aria-activedescendant');
  }
  function choose(a,index) {
    const item=a.items[index]; if(!item) return;
    a.select.selectedIndex=Number(item.dataset.index);
    close(); a.input.value=a.select.selectedOptions[0]?.textContent.trim() || '';
    a.select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function draw(a,query) {
    a.list.replaceChildren(); a.items=[];
    Array.from(a.select.options).forEach((opt,i)=>{
      if(opt.disabled || !matches(query,opt.textContent)) return;
      const el=document.createElement('div'); el.className='compact-select-option'; el.id=a.list.id+'-o'+i;
      el.setAttribute('role','option'); el.dataset.index=i; el.textContent=opt.textContent.trim();
      el.addEventListener('pointerdown',e=>e.preventDefault());
      el.addEventListener('click',()=>choose(a,a.items.indexOf(el)));
      a.list.append(el); a.items.push(el);
    });
    if(!a.items.length) { const empty=document.createElement('div'); empty.className='compact-select-empty'; empty.textContent='Không tìm thấy kết quả'; a.list.append(empty); }
    const selected=a.items.findIndex(el=>Number(el.dataset.index)===a.select.selectedIndex);
    highlight(a,selected>=0?selected:(a.items.length?0:-1)); position(a);
  }
  function open(input,select) {
    if(active?.input===input) return active;
    close();
    const list=document.createElement('div'); list.className='compact-select-list'; list.id=input.getAttribute('aria-controls'); list.setAttribute('role','listbox');
    document.body.append(list); active={input,select,list,items:[],index:-1};
    input.setAttribute('aria-expanded','true'); draw(active,''); return active;
  }
  function enhance(select) {
    const field=select.dataset.rfilter ? 'report-'+select.dataset.rfilter : select.hasAttribute('data-org-group') ? 'org-manager' : select.name;
    if(select.dataset.compactReady || !Object.hasOwn(hints,field)) return;
    select.dataset.compactReady='1';
    const id='compact-select-'+(++serial), wrap=document.createElement('div'); wrap.className='compact-select';
    const input=document.createElement('input'); input.type='text'; input.className='input compact-select-input'; input.id=id;
    input.autocomplete='off'; input.placeholder=hints[field]; input.value=select.selectedOptions[0]?.textContent.trim() || '';
    input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-expanded','false');
    input.setAttribute('aria-controls',id+'-list');
    const label=select.closest('.form-group')?.querySelector('label.form-label');
    if(label) { label.htmlFor=id; input.setAttribute('aria-label',label.textContent.trim()); }
    const arrow=document.createElement('span'); arrow.className='compact-select-arrow'; arrow.textContent='⌄'; arrow.setAttribute('aria-hidden','true');
    select.before(wrap); wrap.append(input,arrow); select.hidden=true;
    if(select.required) { select.required=false; input.required=true; }
    input.addEventListener('focus',()=>{ open(input,select); input.select(); requestAnimationFrame(()=>{ if(document.activeElement===input && input.value===select.selectedOptions[0]?.textContent.trim()) input.select(); }); });
    input.addEventListener('click',()=>{ if(!active) { open(input,select); input.select(); } });
    input.addEventListener('input',()=>{ const a=open(input,select); draw(a,input.value); });
    input.addEventListener('blur',()=>{ if(active?.input===input) close(); });
    input.addEventListener('keydown',e=>{
      if(e.isComposing || e.keyCode===229) return;
      if(e.key==='ArrowDown' || e.key==='ArrowUp') {
        e.preventDefault(); const a=open(input,select), n=a.items.length;
        if(n) highlight(a,(a.index+(e.key==='ArrowDown'?1:n-1)+n)%n); return;
      }
      if(e.key==='Enter' && active?.input===input) { e.preventDefault(); e.stopPropagation(); choose(active,active.index); return; }
      if(e.key==='Escape' && active?.input===input) { e.preventDefault(); e.stopPropagation(); close(); }
      if(e.key==='Tab' && active?.input===input) close();
    });
    arrow.addEventListener('pointerdown',e=>e.preventDefault());
    arrow.addEventListener('click',()=>{ if(active?.input===input) close(); else { input.focus(); open(input,select); input.select(); } });
    select.addEventListener('change',()=>{ input.value=select.selectedOptions[0]?.textContent.trim() || ''; });
  }
  const modal=document.getElementById('modalContainer'), main=document.getElementById('mainContent');
  function scan() {
    if(active && !active.input.isConnected) close(false);
    modal?.querySelectorAll('form[data-action="submit-task-form"] select, form[data-action="submit-project-form"] select[name=ownerId]').forEach(enhance);
    main?.querySelectorAll('select[data-rfilter=dept],select[data-rfilter=user],select[data-rfilter=project],select[data-org-group]').forEach(enhance);
  }
  if(modal) { new MutationObserver(scan).observe(modal,{childList:true,subtree:true}); scan(); }
  if(main) new MutationObserver(scan).observe(main,{childList:true,subtree:true});
  window.addEventListener('resize',()=>{ if(active) position(active); });
  document.addEventListener('scroll',()=>{ if(active) position(active); },true);
})();