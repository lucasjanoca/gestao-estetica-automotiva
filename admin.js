/* InfoTech.io | painel central; a autorização DE VERDADE vive nas RPCs do Supabase. */
(() => {
 'use strict';
 const config={url:'https://yncspxfsvlqdnodlsosb.supabase.co',key:'sb_publishable_jALAHHuvrV5oxj2mugWTCQ_stD_vFyN'};
 const $=id=>document.getElementById(id);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let client,overview={companies:[],companies_pending:[],staff_pending:[],members:[],activity:[]},busy=false,activityUser=null,showActivityHistory=false;
 const activityCutoffs=new Map();
 const appUrl=new URL('index.html',document.baseURI).href;
 const companyName=id=>(overview.companies||[]).find(w=>w.id===id)?.name||'Empresa';
 function message(text,kind='info',duration=3000){const feedback=$('feedback');feedback.innerHTML=`<div class="note ${kind==='error'?'error':kind==='success'?'success':''}">${esc(text)}</div>`;if(duration>0){const notice=feedback.firstElementChild;setTimeout(()=>{if(feedback.firstElementChild===notice)notice.remove();},duration);}}
 function showLogin(text){$('adminBoot')?.classList.add('hidden');activityUser=null;showActivityHistory=false;$('activity').replaceChildren();$('adminApp').classList.add('hidden');$('authScreen').classList.remove('hidden');$('logout').classList.add('hidden');if(text)message(text,'error');}
 function showAdmin(){$('adminBoot')?.classList.add('hidden');$('authScreen').classList.add('hidden');$('adminApp').classList.remove('hidden');$('logout').classList.remove('hidden');}
 async function rpc(name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
 let refreshInFlight=null;
 async function refresh(knownUser=null){if(refreshInFlight)return refreshInFlight;refreshInFlight=(async()=>{const user=knownUser||activityUser&&{id:activityUser};let current=user;if(!current){const {data,error}=await client.auth.getUser();if(error||!data?.user){showLogin('Sua sessão expirou. Entre novamente.');return;}current=data.user;}if(activityUser!==current.id)showActivityHistory=false;const [next,accounts]=await Promise.all([rpc('detailnow_admin_overview'),rpc('detailnow_code_admin_list')]);activityUser=current.id;overview=next;overview.managedAccounts=accounts||[];window.__detailnowManagedAccounts=overview.managedAccounts;render();document.dispatchEvent(new CustomEvent('it-admin-refreshed',{detail:overview}));return overview;})().finally(()=>{refreshInFlight=null;});return refreshInFlight;}
 async function validate(knownUser=null){const user=knownUser||(await client.auth.getUser()).data?.user;if(!user){showLogin();return;}const allowed=await rpc('detailnow_is_platform_admin');if(!allowed){showLogin('Esta conta não possui autorização administrativa.');return;}await refresh(user);showAdmin();document.dispatchEvent(new Event('it-admin-ready'));}
 function date(value){return value?new Date(value).toLocaleDateString('pt-BR'):'—';}
 function inviteMail(email,kind,name){const subject=kind==='company'?`Convite para acessar ${name} no InfoTech.io`:`Seu acesso a ${name} no InfoTech.io`;const body=`Olá!\n\nSeu acesso ao sistema InfoTech.io para ${name} foi preparado.\n\nAcesse: ${appUrl}\nEntre ou crie uma conta usando exatamente este e-mail (${email}), confirme o e-mail de cadastro e entre novamente. O estabelecimento será vinculado automaticamente.\n\nAtenção: não envie sua senha para ninguém.\n\nInfoTech.io`;
 return 'mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);}
 function pendingItem(item,kind){const name=kind==='company'?item.name:companyName(item.workspace_id);const link=inviteMail(item.email,kind,name);return `<div class="invite"><div><strong>${esc(name)}</strong><small>${esc(item.email)}</small><small>Válido até ${date(item.expires_at)}</small></div><div class="actions"><a class="linkbtn btn-sm" href="${esc(link)}">Abrir e-mail</a><button type="button" class="btn btn-sm btn-danger" data-action="revoke" data-kind="${kind}" data-id="${esc(item.id)}">Revogar</button></div></div>`;}
 function accountInfo(m){return (overview.managedAccounts||[]).find(a=>a.user_id===m?.user_id&&a.workspace_id===m?.workspace_id);}
 function accountLabel(m){const a=accountInfo(m);return a?.managed?a.login_code:(m?.email||'Aguardando');}
 function passwordButton(m,suggested=''){if(!m?.user_id||!m?.workspace_id)return '';const a=accountInfo(m);return `<button type="button" class="btn btn-sm btn-quiet" data-it-action="reset-password" data-user="${esc(m.user_id)}" data-workspace="${esc(m.workspace_id)}" data-managed="${a?.managed?'true':'false'}" data-suggested="${esc(suggested)}">Redefinir senha</button>`;}
 function memberSubtitle(m){const company=companyName(m.workspace_id);const name=String(m.display_name||accountInfo(m)?.display_name||'').trim();const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();return name&&norm(name)!==norm(company)?name+' • '+company:company;}
 function render(){
  const companies=overview.companies||[],cp=overview.companies_pending||[],sp=overview.staff_pending||[],members=overview.members||[];
  const ownerFor=c=>members.find(m=>m.workspace_id===c.id&&m.role==='owner'&&m.email===c.owner_email);
  $('countCompanies').textContent=companies.length;$('countActive').textContent=companies.filter(c=>c.status==='active').length;$('countInvites').textContent=cp.length+sp.length;
  $('staffWorkspace').innerHTML=companies.filter(c=>c.status==='active').map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')||'<option value="">Cadastre uma empresa ativa primeiro</option>';
  $('companyRows').innerHTML=companies.map(c=>`<tr><td><strong>${esc(c.name)}</strong><small>Desde ${date(c.created_at)}</small></td><td>${esc(accountLabel(ownerFor(c)))}</td><td>${Number(c.members_count)||0}</td><td>${Number(c.orders_count)||0}</td><td><span class="badge ${c.status==='active'?'':'pause'}">${c.status==='active'?'Ativa':'Suspensa'}</span><div class="actions" style="margin-top:7px">${passwordButton(ownerFor(c),c.name)}<button class="btn btn-sm ${c.status==='active'?'btn-danger':''}" type="button" data-action="status" data-id="${esc(c.id)}" data-next="${c.status==='active'?'suspended':'active'}">${c.status==='active'?'Suspender':'Reativar'}</button></div></td></tr>`).join('')||'<tr><td colspan="5" class="empty">Nenhuma empresa cadastrada.</td></tr>';
  $('companyInvites').className=cp.length?'':'empty';$('companyInvites').innerHTML=cp.map(i=>pendingItem(i,'company')).join('')||'Nenhum convite pendente.';
  $('staffInvites').className=sp.length?'':'empty';$('staffInvites').innerHTML=sp.map(i=>pendingItem(i,'staff')).join('')||'Nenhum convite pendente.';
  $('members').className=members.length?'':'empty';$('members').innerHTML=members.map(m=>`<div class="invite"><div><strong>${esc(accountLabel(m))}</strong><small>${esc(memberSubtitle(m))}</small></div><div class="actions"><span class="badge">${m.role==='owner'?'Proprietário':'Funcionário'}</span>${passwordButton(m,(m.display_name||m.email||'').split('@')[0])}${m.role==='editor'?`<button type="button" class="btn btn-danger btn-sm" data-action="remove-staff" data-id="${esc(m.workspace_id)}" data-email="${esc(m.email)}">Remover</button>`:''}</div></div>`).join('')||'Nenhum usuário encontrado.';
  renderActivity();
 }
 function activityKey(){return 'infotech-admin-activity-cutoff-v1:'+activityUser;}
 function readCutoff(){
  if(!activityUser)return null;
  if(activityCutoffs.has(activityUser))return activityCutoffs.get(activityUser);
  try{const raw=localStorage.getItem(activityKey());if(raw!==null){const parsed=Number(raw);if(Number.isFinite(parsed))return parsed;}}catch(_){}
  return null;
 }
 function setCutoff(value){
  if(!activityUser)return false;
  activityCutoffs.set(activityUser,value);
  try{if(value===null)localStorage.removeItem(activityKey());else localStorage.setItem(activityKey(),String(value));return true;}catch(_){return false;}
 }
 function visibleActivity(){
  const cutoff=readCutoff();
  return (overview.activity||[]).filter(a=>{const t=Date.parse(a.created_at);return cutoff===null||!Number.isFinite(t)||t>cutoff;});
 }
 const activityLabels={company_invited:'Convite de empresa',staff_invited:'Convite de funcionário',company_status:'Alteração do status',invitation_revoked:'Convite revogado',company_invitation_accepted:'Empresa ativada',staff_invitation_accepted:'Funcionário ativado',staff_removed:'Funcionário removido',company_provisioned:'Empresa cadastrada',staff_provisioned:'Funcionário cadastrado',company_deleted:'Empresa excluída',company_exported:'Backup de empresa exportado',password_reset_completed:'Senha redefinida',password_changed:'Senha alterada pelo usuário',account_migrated_to_code:'Acesso migrado para ID de usuário',catalog_updated:'Catálogo de serviços atualizado',state_saved:'Dados da empresa salvos',password_reset_requested:'Redefinição de senha solicitada',company_created:'Empresa criada',company_updated:'Dados da empresa atualizados',staff_updated:'Dados do funcionário atualizados',backup_created:'Backup criado',state_restored:'Dados restaurados',backup_restored:'Backup restaurado',company_logo_updated:'Logo da empresa atualizada',logo_updated:'Logo da empresa atualizada'};
 function renderActivity(){
  const recent=visibleActivity(),cutoff=readCutoff(),root=$('activity');
  const activity=showActivityHistory?(overview.activity||[]):recent;
  root.replaceChildren();
  for(const a of activity){
   const entry=document.createElement('div');entry.className='it-activity-entry';
   const label=document.createElement('strong');label.textContent=Object.prototype.hasOwnProperty.call(activityLabels,a.action)?activityLabels[a.action]:'Atividade registrada';
   const detail=document.createElement('small');const timestamp=new Date(a.created_at);
   detail.textContent=(Number.isFinite(timestamp.getTime())?timestamp.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Data indisponível')+(a.workspace_id?' • '+companyName(a.workspace_id):'');
   entry.append(label,detail);root.append(entry);
  }
  if(!activity.length){const empty=document.createElement('p');empty.className='empty it-activity-empty';empty.textContent=showActivityHistory||cutoff===null?'Nenhuma atividade registrada.':'Nenhuma nova atividade. As próximas aparecerão aqui.';root.append(empty);}
  $('clearActivity').disabled=!activityUser||!recent.some(a=>Number.isFinite(Date.parse(a.created_at)));
  const historyButton=$('restoreActivity');historyButton.hidden=false;historyButton.disabled=!activityUser;historyButton.textContent=showActivityHistory?'Esconder histórico':'Ver histórico';historyButton.setAttribute('aria-pressed',String(showActivityHistory));
  $('activityCount').textContent=activity.length+' '+(activity.length===1?'registro':'registros');
 }
 function installActivity(){
  const root=$('activity'),card=root.closest('.card'),title=card.querySelector('h3');
  const header=document.createElement('div');header.className='it-activity-header';
  title.before(header);header.append(title);
  const actions=document.createElement('div');actions.className='it-activity-actions';
  const clear=document.createElement('button');clear.type='button';clear.id='clearActivity';clear.className='btn btn-sm btn-quiet';clear.textContent='Limpar atividades';clear.disabled=true;
  clear.title='Ocultar atividades já exibidas neste navegador sem apagar a auditoria';
  const restore=document.createElement('button');restore.type='button';restore.id='restoreActivity';restore.className='btn btn-sm btn-quiet';restore.textContent='Ver histórico';restore.disabled=true;restore.setAttribute('aria-pressed','false');restore.setAttribute('aria-controls','activity');
  actions.append(clear,restore);header.append(actions);
  const count=document.createElement('small');count.id='activityCount';count.className='it-activity-count';count.setAttribute('aria-live','polite');root.before(count);
  clear.addEventListener('click',()=>{
   if(busy||!activityUser)return;
   const times=visibleActivity().map(a=>Date.parse(a.created_at)).filter(Number.isFinite);if(!times.length)return;
   if(!confirm('Limpar a lista de atividades deste navegador? Os registros de auditoria serão preservados.'))return;
   const persisted=setCutoff(Math.max(...times));showActivityHistory=false;renderActivity();
   message(persisted?'Lista limpa. Novas atividades continuarão aparecendo normalmente.':'Lista limpa nesta sessão. O navegador não permitiu salvar a preferência.','success',3000);
  });
  restore.addEventListener('click',()=>{
   if(busy||!activityUser)return;
   showActivityHistory=!showActivityHistory;renderActivity();
  });
  const style=document.createElement('style');
  style.textContent='.it-activity-header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px}.it-activity-header h3{margin:0}.it-activity-actions{display:flex;gap:6px;flex-wrap:wrap}.it-activity-actions [hidden]{display:none!important}.it-activity-count{display:block;margin:0 0 7px}.activity{max-height:380px;overflow-y:auto;overscroll-behavior:contain;padding-right:4px}.activity .it-activity-entry{display:grid;gap:3px;padding:10px 0}.it-activity-entry strong{color:#edf5ff;font-size:13px}.it-activity-entry small{font-size:12px}.it-activity-empty{margin:0;padding:24px 10px}.btn:focus-visible,.linkbtn:focus-visible{outline:2px solid #83c3ff;outline-offset:3px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:540px){.grid{grid-template-columns:minmax(0,1fr)}.it-activity-header{align-items:flex-start}.it-activity-actions{width:100%}}';
  document.head.append(style);
 }
 async function perform(fn){if(busy)return;busy=true;document.querySelectorAll('button[type="submit"],button[data-action]').forEach(b=>b.disabled=true);try{await fn();if(!$('adminApp').classList.contains('hidden'))await refresh();}catch(error){if(error?.message?.includes('permission denied for function detailnow_admin_overview')){const auth=await client.auth.getUser();if(auth.error||!auth.data?.user){showLogin('Sua sessão expirou. Entre novamente.');return;}}message(error?.message||'Falha no Supabase.','error');}finally{busy=false;document.querySelectorAll('button[type="submit"],button[data-action]').forEach(b=>b.disabled=false);}}
 document.addEventListener('DOMContentLoaded',async()=>{
  installActivity();
  if(!window.supabase?.createClient){showLogin('Não foi possível carregar o Supabase. Atualize a página.');return;}
  client=window.supabase.createClient(config.url,config.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  window.__detailnowAdminClient=client;window.__detailnowAdminRefresh=async(force=false)=>{if(force&&refreshInFlight){try{await refreshInFlight;}catch(_){}}return refresh();};window.__detailnowAdminBusy=()=>busy;
  $('loginForm').addEventListener('submit',event=>{event.preventDefault();if(busy)return;const form=event.target,button=form.querySelector('button[type="submit"]');button.textContent='Entrando…';busy=true;button.disabled=true;(async()=>{try{const {data,error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});if(error)throw error;await validate(data.user);}catch(error){message(error?.message||'Não foi possível entrar.','error');}finally{busy=false;button.disabled=false;button.textContent='Entrar';}})();});
  try{const {data,error}=await client.auth.getSession();if(error)throw error;if(data?.session)await validate();else showLogin();}catch(error){showLogin(error?.message||'Não foi possível conectar.');}
  $('logout').addEventListener('click',()=>perform(async()=>{const {error}=await client.auth.signOut();if(error)throw error;showLogin();message('Você saiu da conta.','success');}));
  $('companyForm').addEventListener('submit',event=>{event.preventDefault();perform(async()=>{const form=event.target;const name=form.elements.name.value.trim(),email=form.elements.email.value.trim();await rpc('detailnow_admin_invite_company',{p_name:name,p_email:email});form.reset();message('Empresa reservada. Clique em “Abrir e-mail” no convite para enviá-lo ao proprietário.','success');});});
  $('staffForm').addEventListener('submit',event=>{event.preventDefault();perform(async()=>{const form=event.target;await rpc('detailnow_invite_staff',{p_workspace:form.elements.workspace.value,p_email:form.elements.email.value.trim()});form.elements.email.value='';message('Funcionário convidado. Envie o convite por e-mail na lista abaixo.','success');});});
  document.addEventListener('click',event=>{const button=event.target.closest('button[data-action]');if(!button)return;
   const action=button.dataset.action;
   if(action==='status'){const next=button.dataset.next,id=button.dataset.id;const name=companyName(id);perform(async()=>{try{await rpc('detailnow_admin_set_company_status',{p_workspace:id,p_status:next});}catch(error){if(error?.code==='42501'){throw Error('Não foi possível alterar o status: acesso administrativo não autorizado. Entre novamente na conta administrativa.');}throw error;}message(next==='suspended'?`${name} suspensa.`:`${name} reativada.`, 'success');});}
   if(action==='revoke'){if(!confirm('Revogar este convite? O usuário não conseguirá usá-lo.'))return;perform(async()=>{await rpc('detailnow_admin_revoke_invitation',{p_id:button.dataset.id,p_kind:button.dataset.kind});message('Convite revogado.','success');});}
   if(action==='remove-staff'){const email=button.dataset.email,company=companyName(button.dataset.id);if(!confirm(`Remover o funcionário ${email} de ${company}? O acesso será revogado.`))return;perform(async()=>{await rpc('detailnow_remove_staff',{p_workspace:button.dataset.id,p_email:email});message('Acesso do funcionário revogado.','success');});}
  });
 });
})();