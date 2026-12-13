/* InfoTech.io: status de confirmação independente da situação de acesso. */
(() => {
 'use strict';
 let snapshot=null,loading=false,repeat=false;
 const css=document.createElement('style');
 css.textContent='.it-confirmation{margin-left:5px}.it-confirmation.wait{background:#473719;border-color:#8a6629;color:#ffe6a8}.it-confirmation.off{background:#402633;border-color:#884458;color:#ffd7df}.it-confirmation.ok{background:#173c37;border-color:#276953;color:#94e7bb}.it-member-state{display:flex;gap:5px;flex-wrap:wrap;align-items:center}';
 document.head.append(css);
 function status(label,state){const badge=document.createElement('span');badge.className=`badge it-confirmation ${state}`;badge.textContent=label;return badge;}
 function paint(){
   if(!snapshot)return;
   const companies=snapshot.companies||[],members=snapshot.members||[];
   const accounts=window.__detailnowManagedAccounts||[];
   const managedInfo=m=>accounts.find(a=>a.user_id===m?.user_id&&a.workspace_id===m?.workspace_id);
   const rows=[...document.querySelectorAll('#companyRows tr')];
   companies.forEach((company,index)=>{
     const row=rows[index];if(!row)return;
     const badge=row.querySelector('.badge');if(!badge)return;
     const owner=members.find(m=>m.workspace_id===company.id&&m.role==='owner'&&m.email===company.owner_email);
     if(company.status==='active'&&!row.querySelector('button[data-next="active"]')){
       const info=managedInfo(owner);const pending=!owner||!owner.confirmed||!owner.active||!!info?.pending;
       const label=info?.pending?(info.expired?'Primeiro acesso expirado':'Definição de senha pendente'):pending?'Pendente de confirmação':'Ativa';
       if(badge.textContent!==label)badge.textContent=label;
       badge.classList.toggle('pause',pending);
       badge.classList.toggle('it-confirmation',pending);
       badge.classList.toggle('wait',pending);
     }
   });
   const count=document.getElementById('countActive');
   if(count)count.textContent=String(companies.filter(c=>c.status==='active'&&members.some(m=>m.workspace_id===c.id&&m.role==='owner'&&m.email===c.owner_email&&m.confirmed&&m.active&&!managedInfo(m)?.pending)).length);
   const memberRows=[...document.querySelectorAll('#members > .invite')];
   members.forEach((member,index)=>{
     const row=memberRows[index];if(!row)return;
     const actions=row.querySelector('.actions');if(!actions)return;
     let slot=actions.querySelector('.it-member-state');
     if(!slot){slot=document.createElement('span');slot.className='it-member-state';actions.prepend(slot);}
     const company=companies.find(c=>c.id===member.workspace_id);
     const info=managedInfo(member);
     const accessActive=member.active&&company?.status==='active'&&member.confirmed&&!info?.pending;
     const emailLabel=info?.managed?(info.pending?(info.expired?'Primeiro acesso expirado':'Definição de senha pendente'):'Senha definida'):member.confirmed?'E-mail confirmado':'Pendente de confirmação';
     const accessLabel=accessActive?'Acesso ativo':'Acesso bloqueado';
     if(slot.dataset.email===emailLabel&&slot.dataset.access===accessLabel)return;
     slot.replaceChildren(status(emailLabel,member.confirmed&&!info?.pending?'ok':'wait'),status(accessLabel,accessActive?'ok':'off'));
     slot.dataset.email=emailLabel;slot.dataset.access=accessLabel;
   });
 }
 async function refreshStatus(){
   if(loading){repeat=true;return;}
   const client=window.__detailnowAdminClient;if(!client)return;
   loading=true;
   try{
     const {data:{user},error:authError}=await client.auth.getUser();
     if(authError||!user){snapshot=null;return;}
     const {data:allowed,error:allowedError}=await client.rpc('detailnow_is_platform_admin');
     if(allowedError||allowed!==true){snapshot=null;return;}
     const {data,error}=await client.rpc('detailnow_admin_overview');
     if(error)throw error;const {data:accounts,error:accountError}=await client.rpc('detailnow_code_admin_list');if(accountError)throw accountError;window.__detailnowManagedAccounts=accounts||[];snapshot=data;paint();
   }catch(error){console.warn('Não foi possível atualizar situação das contas:',error?.message||'erro desconhecido');}
   finally{loading=false;if(repeat){repeat=false;refreshStatus();}}
 }
 document.addEventListener('DOMContentLoaded',()=>{
   const companyRows=document.getElementById('companyRows'),members=document.getElementById('members');
   if(companyRows)new MutationObserver(refreshStatus).observe(companyRows,{childList:true});
   if(members)new MutationObserver(refreshStatus).observe(members,{childList:true});
   refreshStatus();
   window.addEventListener('focus',refreshStatus);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshStatus();});
 });
})();