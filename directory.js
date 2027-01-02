(function () {
  const S=window.FUTA.store, UI=window.FUTA.ui;
  let userQuery='';
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').trim();
  const matches=(query,values)=>norm(query).split(/\s+/).every(word=>norm(values.join(' ')).includes(word));
  const userValues=u=>[u.name,u.username,u.email,u.workEmail,u.phone,u.role,S.getDept(u.deptId).name,u.status,u.tier,'cấp '+u.tier];
  const userMatch=u=>matches(userQuery,userValues(u));
  document.addEventListener('input',e=>{
    if(e.target.id==='accountSearch') {
      userQuery=e.target.value;
      document.querySelectorAll('[data-account-search]').forEach(row=>row.hidden=!matches(userQuery,[row.dataset.accountSearch]));
      const count=document.getElementById('accountSearchCount');
      if(count) count.textContent=document.querySelectorAll('[data-account-search]:not([hidden])').length+' kết quả';
    }
    if(e.target.id==='dmSearch') document.dispatchEvent(new Event('fhs-dm-search'));
  });
  window.FUTA.directory={norm,matches,userValues,userMatch,getUserQuery:()=>userQuery,setUserQuery:q=>{userQuery=q;}};
})();