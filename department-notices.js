(function () {
  const S=window.FUTA.store, UI=window.FUTA.ui;
  let rows=[], loading=false, error='', dept='all', query='', owner=null;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
  const matches=(q,s)=>norm(q).split(/\s+/).every(w=>norm(s).includes(w));
  const root=()=>document.getElementById('noticePanel');
  const safeError=err=>err.code==='PGRST202'?'Hãy chạy department_notice_updates.sql trên Supabase sau department_notices.sql.':err.message || 'Không tải được thông báo.';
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
  async function readPdf(file) {
    if(!/\.pdf$/i.test(file.name) || file.size>5*1024*1024) throw Error('Chọn file PDF tối đa 5 MB mỗi tệp.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-') throw Error('File đã chọn không phải PDF.');
    let binary=''; for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {name:file.name,data:btoa(binary)};
  }
  function create(row=null) {
    const departments=S.getDepartments(), me=S.currentUser(), editing=!!row;
    const dialog=overlay(editing?'Sửa thông báo':'Soạn thông báo',`<form class="notice-form">
      <label>Tiêu đề <input name="title" class="input" required maxlength="200" value="${UI.esc(row?.title || '')}" placeholder="Nhập tiêu đề thông báo"></label>
      <label>Bộ phận <select name="dept" class="select" required><option value="">Chọn bộ phận</option>${departments.map(d=>`<option value="${UI.esc(d.id)}" ${d.id===(row?.deptId || me?.deptId)?'selected':''}>${UI.esc(d.name)}</option>`).join('')}</select></label>
      <fieldset class="notice-audience"><legend>Bộ phận nhận thêm</legend>${departments.map(d=>`<label><input type="checkbox" name="extraDept" value="${UI.esc(d.id)}" ${row?.departmentIds?.includes(d.id)?'checked':''}> ${UI.esc(d.name)}</label>`).join('')}</fieldset>
      <fieldset class="notice-audience"><legend>Người xem bổ sung</legend>
        <input type="search" class="input" data-notice-user-search placeholder="Tìm tên người xem..." aria-label="Tìm người xem">
        <div class="notice-audience-users">${S.getUsers().filter(u=>u.status==='active').map(u=>`<label data-notice-user-name="${UI.esc(u.name)}"><input type="checkbox" name="viewer" value="${UI.esc(u.id)}" ${row?.viewerIds?.includes(u.id)?'checked':''}> ${UI.esc(u.name)} <small>· ${UI.esc(S.getDept(u.deptId).name)}</small></label>`).join('')}</div>
      </fieldset>
      <label>Nội dung <textarea name="body" class="textarea" required maxlength="20000" rows="5" placeholder="Nhập nội dung thông báo">${UI.esc(row?.body || '')}</textarea></label>
      <label>${editing?'Bổ sung PDF':'Đính kèm PDF'} (tối đa 5 MB/tệp) <input name="pdf" type="file" accept=".pdf,application/pdf" ${editing?'multiple':''} class="input"></label>
      ${editing?'<small>Các tệp đã đính kèm được giữ nguyên.</small>':''}
      <p class="notice-form-error" role="status"></p><div class="notice-dialog-actions"><button type="button" class="btn btn-secondary" data-notice-close>Hủy</button><button type="submit" class="btn btn-primary">${editing?'Lưu thay đổi':'Lưu thông báo'}</button></div></form>`);
    const form=dialog.layer.querySelector('form'), status=form.querySelector('.notice-form-error');
    form.onsubmit=async e=>{
      e.preventDefault(); const submit=form.querySelector('[type=submit]'); status.textContent=''; submit.disabled=true;
      try {
        const files=[]; for(const file of form.elements.pdf.files) files.push(await readPdf(file));
        const fd=new FormData(form), packed=JSON.stringify({noticeFormat:1,text:form.elements.body.value.trim(),
          viewerIds:fd.getAll('viewer'),departmentIds:fd.getAll('extraDept').filter(id=>id!==fd.get('dept'))});
        if(packed.length>20000) throw Error('Nội dung và danh sách người xem vượt giới hạn lưu trữ.');
        if(editing) await S.noticeUpdate(row.id,form.elements.title.value.trim(),form.elements.dept.value,packed,files);
        else await S.noticeCreate(form.elements.title.value.trim(),form.elements.dept.value,packed,files[0]?.name || '',files[0]?.data || '');
        dialog.close(); await load();
      } catch(err) { status.textContent=safeError(err); submit.disabled=false; }
    };
  }
  async function detail(id) {
    const row=rows.find(r=>String(r.id)===String(id)); if(!row) return;
    const own=row.createdBy===S.currentUser()?.id;
    const dialog=overlay(row.title,`<div class="notice-detail"><div class="notice-card-meta"><span class="notice-dept">${UI.esc(S.getDept(row.deptId).name)}</span><small>${UI.esc(S.formatDateTime(row.createdAt))}</small></div>
      <p class="notice-detail-body">${UI.esc(row.body)}</p><small>Người soạn · ${UI.esc(S.getUser(row.createdBy)?.name || row.createdBy)}</small>
      <div class="notice-audience-summary"><strong>Đối tượng nhận</strong>
        <span>Bộ phận · ${UI.esc([row.deptId,...(row.departmentIds || [])].filter((x,i,a)=>a.indexOf(x)===i).map(id=>S.getDept(id).name).join(', '))}</span>
        <span>Người xem bổ sung · ${UI.esc((row.viewerIds || []).map(id=>S.getUser(id)?.name || id).join(', ') || 'Không có')}</span></div>
      <div class="notice-attachments"><strong>Tệp đính kèm</strong>
        ${row.fileName?`<button type="button" class="btn btn-secondary" data-download-primary>📎 ${UI.esc(row.fileName)}</button>`:''}
        <div data-extra-list>Đang tải...</div></div>
      <div class="notice-audience-summary"><strong>Lịch sử</strong><span>Đã tạo · ${UI.esc(S.getUser(row.createdBy)?.name || row.createdBy)} · ${UI.esc(S.formatDateTime(row.createdAt))}</span><div data-history-list></div></div>
      ${own?'<button type="button" class="btn btn-primary" data-edit-notice>✎ Sửa thông báo</button>':''}<p class="notice-form-error" role="status"></p></div>`);
    const status=dialog.layer.querySelector('.notice-form-error');
    dialog.layer.querySelector('[data-download-primary]')?.addEventListener('click',()=>download(id,status));
    dialog.layer.querySelector('[data-edit-notice]')?.addEventListener('click',()=>{ dialog.close(); create(row); });
    try {
      const info=await S.noticeDetails(id);
      const files=info?.extraFiles || [], list=dialog.layer.querySelector('[data-extra-list]');
      list.innerHTML=files.map(f=>`<button type="button" class="btn btn-secondary" data-file-index="${Number(f.index)}">📎 ${UI.esc(f.name)}</button>`).join('') || (row.fileName?'':'Chưa có tệp.');
      list.querySelectorAll('[data-file-index]').forEach(b=>b.onclick=()=>download(id,status,Number(b.dataset.fileIndex)));
      dialog.layer.querySelector('[data-history-list]').innerHTML=(info?.history || []).slice().reverse().map(h=>`<p>Cập nhật · ${UI.esc(S.getUser(h.actorId)?.name || h.actorId)} · ${UI.esc(S.formatDateTime(h.time))}${h.files?.length?' · Thêm PDF: '+UI.esc(h.files.join(', ')):''}</p>`).join('');
    } catch(err) { status.textContent=safeError(err); dialog.layer.querySelector('[data-extra-list]').textContent=''; }
  }
  async function download(id,status,index=-1) {
    if(status) status.textContent='Đang tải PDF...';
    try {
      const result=index<0 ? await S.noticeFile(id) : await S.noticeExtraFile(id,index);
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