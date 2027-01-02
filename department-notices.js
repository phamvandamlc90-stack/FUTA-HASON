(function () {
  const S=window.FUTA.store, UI=window.FUTA.ui;
  let rows=[], loading=false, error='', dept='all', query='', owner=null;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
  const matches=(q,s)=>norm(q).split(/\s+/).every(w=>norm(s).includes(w));
  const root=()=>document.getElementById('noticePanel');
  const safeError=err=>err.code==='PGRST202'?'Hãy chạy department_notices.sql trên Supabase.':err.message || 'Không tải được thông báo.';
  function unpack(row) {
    try { const v=JSON.parse(row.body); if(v && v.noticeFormat===1 && typeof v.text==='string') return {...row,body:v.text,viewerIds:Array.isArray(v.viewerIds)?v.viewerIds:[],departmentIds:Array.isArray(v.departmentIds)?v.departmentIds:[]}; }
    catch(_) {}
    return {...row,viewerIds:[],departmentIds:[]};
  }
  function render() {
    return `<section id="noticePanel" class="notice-panel">
      <div class="notice-header"><div><h2>Văn bản thông báo</h2><p>Thông báo và tài liệu theo bộ phận</p></div><button type="button" class="btn btn-primary" data-notice-create>＋ Soạn thông báo</button></div>
      <div class="notice-filters"><input type="search" class="input" data-notice-search placeholder="Tìm tiêu đề, nội dung..." aria-label="Tìm thông báo" value="${UI.esc(query)}">
        <select class="select" data-notice-dept aria-label="Lọc bộ phận"><option value="all">Tất cả bộ phận</option>${S.getDepartments().map(d=>`<option value="${UI.esc(d.id)}" ${dept===d.id?'selected':''}>${UI.esc(d.name)}</option>`).join('')}</select></div>
      <div class="notice-list" data-notice-list></div></section>`;
  }
  function paint() {
    const panel=root(); if(!panel) return;
    const list=panel.querySelector('[data-notice-list]');
    if(loading) { list.textContent='Đang tải thông báo...'; return; }
    if(error) { list.innerHTML=`<p class="notice-error">${UI.esc(error)}</p><button type="button" class="btn btn-secondary" data-notice-retry>Thử lại</button>`; return; }
    const filtered=rows.filter(r=>(dept==='all'||r.deptId===dept) && matches(query,[r.title,r.body,S.getDept(r.deptId).name].join(' ')));
    list.innerHTML=filtered.map(r=>`<article class="notice-card">
      <div class="notice-card-meta"><span class="notice-dept">${UI.esc(S.getDept(r.deptId).name)}</span><small>${UI.esc(S.formatDateTime(r.createdAt))}</small></div>
      <button type="button" class="notice-title" data-notice-open="${UI.esc(r.id)}">${UI.esc(r.title)}</button>
      <p>${UI.esc(String(r.body||'').slice(0,180))}</p>
      <div class="notice-card-bottom"><small>Người soạn · ${UI.esc(S.getUser(r.createdBy)?.name || r.createdBy)}</small>
      ${r.fileName?`<button type="button" class="notice-file" data-notice-download="${UI.esc(r.id)}">📎 Tải PDF · ${UI.esc(r.fileName)}</button>`:''}</div>
    </article>`).join('') || '<div class="notice-empty">Chưa có thông báo phù hợp.</div>';
  }
  async function load() {
    const user=S.currentUser()?.id; if(!user) return;
    owner=user; loading=true; error=''; paint();
    try { const result=await S.noticeList(); if(S.currentUser()?.id===user && owner===user) rows=(result || []).map(unpack); }
    catch(err) { if(owner===user) error=safeError(err); }
    finally { if(owner===user) { loading=false; paint(); } }
  }
  function mount(main) {
    if(owner!==S.currentUser()?.id) { rows=[]; query=''; dept='all'; error=''; }
    main.innerHTML=render(); load();
  }
  function overlay(title,content) {
    const layer=document.createElement('div'); layer.className='notice-overlay';
    layer.innerHTML=`<section class="notice-dialog" role="dialog" aria-modal="true" aria-label="${UI.esc(title)}"><header><h3>${UI.esc(title)}</h3><button type="button" data-notice-close aria-label="Đóng">×</button></header>${content}</section>`;
    const previous=document.activeElement;
    const close=()=>{ layer.remove(); document.removeEventListener('keydown',key); if(previous?.isConnected) previous.focus(); };
    const key=e=>{ if(e.key==='Escape') close(); };
    layer.addEventListener('click',e=>{ if(e.target===layer || e.target.closest('[data-notice-close]')) close(); });
    document.body.append(layer); document.addEventListener('keydown',key); layer.querySelector('[data-notice-close]').focus();
    return {layer,close};
  }
  function create() {
    const departments=S.getDepartments(), me=S.currentUser();
    const dialog=overlay('Soạn thông báo',`<form class="notice-form">
      <label>Tiêu đề <input name="title" class="input" required maxlength="200" placeholder="Nhập tiêu đề thông báo"></label>
      <label>Bộ phận <select name="dept" class="select" required><option value="">Chọn bộ phận</option>${departments.map(d=>`<option value="${UI.esc(d.id)}" ${d.id===me?.deptId?'selected':''}>${UI.esc(d.name)}</option>`).join('')}</select></label>
      <fieldset class="notice-audience"><legend>Bộ phận nhận thêm</legend>
        ${departments.map(d=>`<label><input type="checkbox" name="extraDept" value="${UI.esc(d.id)}"> ${UI.esc(d.name)}</label>`).join('')}</fieldset>
      <fieldset class="notice-audience"><legend>Người xem bổ sung</legend>
        <input type="search" class="input" data-notice-user-search placeholder="Tìm tên người xem..." aria-label="Tìm người xem">
        <div class="notice-audience-users">${S.getUsers().filter(u=>u.status==='active').map(u=>`<label data-notice-user-name="${UI.esc(u.name)}"><input type="checkbox" name="viewer" value="${UI.esc(u.id)}"> ${UI.esc(u.name)} <small>· ${UI.esc(S.getDept(u.deptId).name)}</small></label>`).join('')}</div>
      </fieldset>
      <label>Nội dung <textarea name="body" class="textarea" required maxlength="20000" rows="5" placeholder="Nhập nội dung thông báo"></textarea></label>
      <label>Đính kèm PDF (tùy chọn, tối đa 5 MB) <input name="pdf" type="file" accept=".pdf,application/pdf" class="input"></label>
      <p class="notice-form-error" role="status"></p><div class="notice-dialog-actions"><button type="button" class="btn btn-secondary" data-notice-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu thông báo</button></div></form>`);
    const form=dialog.layer.querySelector('form'), status=form.querySelector('.notice-form-error');
    form.onsubmit=async e=>{
      e.preventDefault(); const file=form.elements.pdf.files[0], submit=form.querySelector('[type=submit]');
      status.textContent='';
      if(file && (!/\.pdf$/i.test(file.name) || file.size>5*1024*1024)) { status.textContent='Chọn file PDF tối đa 5 MB.'; return; }
      submit.disabled=true;
      try {
        let data='';
        if(file) {
          const bytes=new Uint8Array(await file.arrayBuffer());
          if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-') throw Error('File đã chọn không phải PDF.');
          let binary=''; for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
          data=btoa(binary);
        }
        const fd=new FormData(form), text=form.elements.body.value.trim();
        const packed=JSON.stringify({noticeFormat:1,text,viewerIds:fd.getAll('viewer'),departmentIds:fd.getAll('extraDept').filter(id=>id!==fd.get('dept'))});
        if(packed.length>20000) throw Error('Nội dung và danh sách người xem vượt giới hạn lưu trữ.');
        await S.noticeCreate(form.elements.title.value.trim(),form.elements.dept.value,packed,file?.name || '',data);
        dialog.close(); await load();
      } catch(err) { status.textContent=safeError(err); submit.disabled=false; }
    };
  }
  async function detail(id) {
    const row=rows.find(r=>String(r.id)===String(id)); if(!row) return;
    const dialog=overlay(row.title,`<div class="notice-detail"><div class="notice-card-meta"><span class="notice-dept">${UI.esc(S.getDept(row.deptId).name)}</span><small>${UI.esc(S.formatDateTime(row.createdAt))}</small></div>
      <p class="notice-detail-body">${UI.esc(row.body)}</p><small>Người soạn · ${UI.esc(S.getUser(row.createdBy)?.name || row.createdBy)}</small>
      <div class="notice-audience-summary"><strong>Đối tượng nhận</strong>
        <span>Bộ phận · ${UI.esc([row.deptId,...(row.departmentIds || [])].filter((x,i,a)=>a.indexOf(x)===i).map(id=>S.getDept(id).name).join(', '))}</span>
        <span>Người xem bổ sung · ${UI.esc((row.viewerIds || []).map(id=>S.getUser(id)?.name || id).join(', ') || 'Không có')}</span>
      </div>
      <div class="notice-audience-summary"><strong>Lịch sử</strong><span>Đã tạo · ${UI.esc(S.getUser(row.createdBy)?.name || row.createdBy)} (${UI.esc(row.createdBy)})</span><small>${UI.esc(S.formatDateTime(row.createdAt))}</small></div>
      ${row.fileName?`<button type="button" class="btn btn-secondary" data-notice-download="${UI.esc(row.id)}">📎 Tải PDF · ${UI.esc(row.fileName)}</button>`:''}<p class="notice-form-error" role="status"></p></div>`);
    dialog.layer.querySelector('[data-notice-download]')?.addEventListener('click',()=>download(id,dialog.layer.querySelector('.notice-form-error')));
  }
  async function download(id,status) {
    if(status) status.textContent='Đang tải PDF...';
    try {
      const result=await S.noticeFile(id);
      if(!result?.data) throw Error('Không tìm thấy PDF.');
      const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      const a=document.createElement('a'); a.href=url; a.download=result.name || 'thong-bao.pdf'; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000); if(status) status.textContent='';
    } catch(err) { if(status) status.textContent=safeError(err); else alert(safeError(err)); }
  }
  document.addEventListener('input',e=>{
    if(e.target.matches('[data-notice-user-search]')) {
      e.target.closest('.notice-audience').querySelectorAll('[data-notice-user-name]').forEach(row=>{row.hidden=!matches(e.target.value,row.dataset.noticeUserName);});
    }
    if(e.target.matches('[data-notice-search]')) { query=e.target.value; paint(); } });
  document.addEventListener('change',e=>{ if(e.target.matches('[data-notice-dept]')) { dept=e.target.value; paint(); } });
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-notice-create]')) create();
    else if(e.target.closest('[data-notice-retry]')) load();
    else if(e.target.closest('[data-notice-open]')) detail(e.target.closest('[data-notice-open]').dataset.noticeOpen);
    else { const b=e.target.closest('[data-notice-download]'); if(b && !b.closest('.notice-overlay')) download(b.dataset.noticeDownload); }
  });
  window.FUTA.notices={ mount };
})();