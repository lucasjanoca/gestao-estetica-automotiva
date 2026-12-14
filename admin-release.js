/* InfoTech.io | correções do painel: criação segura e exclusão com exportação. */
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[c]));
 const url = 'https://yncspxfsvlqdnodlsosb.supabase.co';
 const key = 'sb_publishable_jALAHHuvrV5oxj2mugWTCQ_stD_vFyN';
 let client, working = false, backup = null;
 window.__detailnowAdminOperationPending=()=>working||!!(backup&&Date.now()<backup.until);
 const style = document.createElement('style');
 style.textContent = `#companyForm,#staffForm{display:none!important}.it-access{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-bottom:24px}.it-access form{margin-top:12px}.it-help{font-size:12px;color:#c4d7ee;margin-top:12px}.it-credentials{width:min(520px,calc(100% - 24px));color:#edf5ff;overflow-wrap:anywhere;max-height:90vh;overflow:auto}.it-credentials::backdrop{background:#020811c9}.it-credentials strong{display:block;padding:10px;background:#071321;border-radius:8px;user-select:all;font-family:monospace;font-size:15px}.it-credentials p{margin:12px 0}.it-credentials .actions{margin-top:18px}.it-danger:disabled{opacity:.37;cursor:not-allowed;filter:saturate(.35);pointer-events:none}.it-danger{background:#421f2a!important;border-color:#b35c71!important;color:#ffe1e7!important}@media(max-width:760px){.it-access{grid-template-columns:1fr}.it-access .card{padding:16px}}`;
 document.head.appendChild(style);
 const flash = (text, error = false) => { const feedback=$('feedback');feedback.innerHTML=`<div class="note ${error?'error':'success'}">${escapeHtml(text)}</div>`;const item=feedback.firstElementChild;setTimeout(()=>{if(feedback.firstElementChild===item)item.remove();},3000); };
 async function rpc(name, args = {}) { const {data,error} = await client.rpc(name,args); if(error)throw Error(error.message || 'Falha no banco.'); return data; }
 async function authorized() {
  const {data,error} = await client.auth.getUser();
  if(error || !data?.user)throw Error('Entre novamente na sua conta administrativa.');
  if(await rpc('detailnow_is_platform_admin') !== true)throw Error('Acesso reservado à administração InfoTech.io.');
 }
 async function managed(action,body) {
  const {data,error}=await client.functions.invoke('detailnow-code-access',{body:{action,...body}});
  if(error){let reason='';try{const p=await error.context?.clone().json();reason=p?.error||'';}catch(_){}throw Error(reason||'Não foi possível concluir a operação.');}
  if(!data?.ok||!data?.data)throw Error(data?.error||'O servidor não confirmou a operação.');
  return data.data;
 }
 function showCredentials(data,title) {
  if(!data?.login_code)throw Error('ID não retornado.');
  const dialog=document.createElement('dialog');dialog.className='card it-credentials';dialog.setAttribute('aria-label','ID de acesso');
  const heading=document.createElement('h3');heading.textContent=title;
  const activationId=data.login_code;
  const info=document.createElement('p');info.textContent=Number(data.expires_hours)===0.5?'Envie o ID ao cliente. Ele tem 30 minutos para criar a senha.':'Envie o ID ao cliente. Contas com dados existentes exigem confirmação de segurança.';
  const code=document.createElement('p');const codeLabel=document.createElement('small');codeLabel.textContent='ID do usuário';const codeValue=document.createElement('strong');codeValue.textContent=data.login_code;code.append(codeLabel,codeValue);
  const note=document.createElement('small');note.setAttribute('role','status');
  const actions=document.createElement('div');actions.className='actions';
  const copy=document.createElement('button');copy.type='button';copy.className='btn btn-primary';copy.textContent='Copiar ID';
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(activationId);note.textContent='ID copiado.';}catch(_){note.textContent='Selecione e copie os dados manualmente.';}});
  const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='Concluir';close.onclick=()=>{dialog.close();};
  actions.append(copy,close);dialog.append(heading,info,code,note,actions);document.body.append(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();refreshPanel().catch(()=>flash('Não foi possível atualizar a lista. Tente novamente.',true));},{once:true});dialog.showModal();
 }
 function setupPanel(){const root=$('itAccess');if(!root||$('itSetupRequests'))return;const el=document.createElement('section');el.id='itSetupRequests';el.className='card';el.hidden=true;el.style.marginBottom='20px';el.innerHTML='<div class="eyebrow">SEGURANÇA</div><h3>Liberação de senha</h3><p class="it-help">Confira a referência na tela do cliente antes de autorizar. Nunca aprove solicitações desconhecidas.</p><div id="itSetupList" aria-live="polite">Nenhuma solicitação pendente.</div>';root.after(el);}
 let setupBusy=false,setupSignature='';
 async function refreshSetup(){if(setupBusy||!$('itSetupList')||$('adminApp')?.classList.contains('hidden'))return;setupBusy=true;try{const data=await rpc('detailnow_code_setup_requests');const rows=Array.isArray(data)?data:[];const signature=JSON.stringify(rows);if(signature===setupSignature)return;setupSignature=signature;const list=$('itSetupList');list.replaceChildren();if(!rows.length){$('itSetupRequests').hidden=true;list.textContent='Nenhuma solicitação pendente.';return;}$('itSetupRequests').hidden=false;for(const row of rows){const item=document.createElement('div');item.className='invite';const details=document.createElement('div');const name=document.createElement('strong');name.textContent=row.login_code+' · '+(row.workspace||'');const ref=document.createElement('small');ref.textContent='Referência: '+row.ref;details.append(name,ref);const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-primary';b.textContent=row.approved?'Autorizado':'Autorizar senha';b.disabled=!!row.approved;b.onclick=async()=>{if(!confirm('Você confirmou com o cliente a referência '+row.ref+' exibida na tela dele?'))return;b.disabled=true;try{await authorized();await rpc('detailnow_code_setup_approve',{p_request:row.request_id});setupSignature='';flash('Criação de senha autorizada.');}catch(error){flash(error.message||'Não foi possível autorizar.',true);}finally{b.disabled=false;await refreshSetup();}};item.append(details,b);list.append(item);}}catch(error){$('itSetupList').textContent='Não foi possível consultar solicitações.';setupSignature='';}finally{setupBusy=false;}}
 function normalizeCode(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);}
 async function refreshPanel(){if(typeof window.__detailnowAdminRefresh!=='function')throw Error('Painel indisponível.');await window.__detailnowAdminRefresh(true);await refreshSetup();}
 async function finish(text){flash(text);try{await refreshPanel();}catch(_){flash(text+' Não foi possível atualizar a lista. Atualize o painel quando necessário.',true);}}
 async function perform(fn) {
  if(working)return;
  working=true;
  document.querySelectorAll('[data-it-submit],[data-it-action]').forEach(b=>b.disabled=true);
  try {await authorized();await fn();} catch(error){flash(error?.message || 'Não foi possível concluir.',true);}
  finally {working=false;document.querySelectorAll('[data-it-submit],[data-it-action]').forEach(b=>b.disabled=b.dataset.locked==='true');}
 }
 const forms = `<section class="it-access" id="itAccess"><article class="card"><div class="eyebrow">CADASTRO DE EMPRESAS</div><h3>Nova empresa e proprietário</h3><form id="itCompanyForm"><label>Nome do estabelecimento<input name="name" required minlength="2" maxlength="90" placeholder="Ex.: Oliveira Estética Automotiva"></label><label>Nome para o ID<input name="code" required minlength="3" maxlength="48" pattern="[a-z0-9][a-z0-9\\-]{2,47}" autocomplete="off" placeholder="oliveira-estetica"></label><button data-it-submit class="btn btn-primary" type="submit">Criar empresa e conta</button></form></article><article class="card"><div class="eyebrow">EQUIPE</div><h3>Cadastrar funcionário</h3><form id="itStaffForm"><label>Estabelecimento<select id="itStaffCompany" name="workspace" required></select></label><label>Nome do funcionário<input name="name" required minlength="2" maxlength="90" autocomplete="off" placeholder="Nome do funcionário"></label><label>Nome para o ID<input name="code" required minlength="3" maxlength="48" pattern="[a-z0-9][a-z0-9\\-]{2,47}" autocomplete="off" placeholder="oliveira-joao"></label><button data-it-submit class="btn btn-primary" type="submit">Criar funcionário</button></form></article></section>`;
 function install() {
  const first = $('adminApp')?.querySelector('section.section.layout');
  if(first && !$('itAccess')){first.insertAdjacentHTML('beforebegin',forms);first.classList.add('hidden');}
  const invites = $('companyInvites')?.closest('section.section.layout'); if(invites)invites.classList.add('hidden');
  const invitesMetric = $('countInvites')?.closest('.metric'); if(invitesMetric)invitesMetric.classList.add('hidden');
  for(const [formId,isStaff] of [['itCompanyForm',false],['itStaffForm',true]]){
   const form=$(formId);if(!form)continue;
   form.elements.name.addEventListener('input',()=>{if(!form.elements.code.dataset.edited)form.elements.code.value=normalizeCode(form.elements.name.value);});
   form.elements.code.addEventListener('input',()=>{form.elements.code.dataset.edited='1';form.elements.code.value=normalizeCode(form.elements.code.value);});
   form.addEventListener('submit',event=>{
    event.preventDefault();if(!form.reportValidity())return;
    perform(async()=>{
     const name=form.elements.name.value.trim(),code=form.elements.code.value.trim(),workspace=isStaff?form.elements.workspace.value:null;
     if(isStaff&&!workspace)throw Error('Selecione uma empresa ativa.');
     const data=await managed('admin_create',{name,code,workspace_id:workspace});
     form.reset();showCredentials(data,isStaff?'Funcionário cadastrado':'Empresa cadastrada');
    });
   });
  }

 }
 async function loadCompanies(){const data=await window.__detailnowAdminRefresh?.();if(data)paintCompanies(data.companies||[]);}
 function paintCompanies(companies){
  const selector = $('itStaffCompany');if(!selector)return;
  const current=selector.value;
  selector.innerHTML=companies.filter(c=>c.status==='active').map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('') || '<option value="">Nenhuma empresa ativa</option>';
  if([...selector.options].some(option=>option.value===current))selector.value=current;
 }
 function addDeleteButtons(){
  for(const row of $('companyRows')?.querySelectorAll('tr') || []){
   const status = row.querySelector('button[data-action="status"]');
   if(!status || row.querySelector('[data-it-action="delete"]'))continue;
   const company=row.querySelector('td strong')?.textContent?.trim() || '';
   const button=document.createElement('button');
   button.type='button';button.className='btn btn-sm it-danger';button.textContent='Excluir';
   button.dataset.itAction='delete';button.dataset.workspace=status.dataset.id;button.dataset.company=company;
   button.dataset.locked=String(status.dataset.next!=='active');button.disabled=working||button.dataset.locked==='true';button.title=button.dataset.locked==='true'?'Suspenda a conta para liberar a exclusão':'Excluir estabelecimento suspenso';
   if(backup?.id===status.dataset.id&&button.dataset.locked==='false')button.textContent='Confirmar exclusão definitiva';
   status.parentElement?.appendChild(button);
  }
 }
 async function resetAccount(button){
  const user_id=button.dataset.user,workspace_id=button.dataset.workspace;
  if(!user_id||!workspace_id)throw Error('Conta inválida.');
  if(button.dataset.managed==='true'){
   if(!confirm('Redefinir senha? O ID permanece o mesmo. A senha anterior e as sessões serão invalidadas.'))return;
   showCredentials(await managed('admin_reset',{user_id,workspace_id}),'Criação de nova senha liberada');return;
  }
  const code=prompt('Esta conta usa e-mail. Para migrar apenas o acesso à estética, informe o novo usuário. Os dados e a conta dos demais sistemas serão preservados.',button.dataset.suggested||'');
  if(code===null)return;
  const normalized=normalizeCode(code);
  if(!/^[a-z0-9][a-z0-9-]{2,47}$/.test(normalized))throw Error('Informe um usuário válido com pelo menos 3 caracteres.');
  if(!confirm('Migrar esta conta para usuário e senha? O login antigo deixará de acessar esta estética.'))return;
  showCredentials(await managed('admin_migrate',{user_id,workspace_id,code:normalized}),'Acesso migrado');
 }
 function downloadBackup(data,name,id){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const href=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=href;anchor.download=`infotech-backup-${name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9-]/gi,'-').slice(0,35)}-${id.slice(0,8)}.json`;
  document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);
 }
 async function deleteCompany(button){
  if(button.dataset.locked==='true')return;
  const id=button.dataset.workspace,name=button.dataset.company;
  if(!id||!name)throw Error('Empresa inválida. Atualize a página.');
  const preview=await rpc('detailnow_admin_delete_preview',{p_workspace:id});
  if(preview.status!=='suspended'){backup=null;button.textContent='Excluir';button.dataset.locked='true';button.disabled=true;throw Error('Suspenda a empresa antes de excluir.');}
  if(!backup||backup.id!==id||backup.revision!==preview.revision||Date.now()>backup.until){
   backup=null;
   document.querySelectorAll('[data-it-action="delete"]').forEach(b=>b.textContent='Excluir');
   const data=await rpc('detailnow_admin_export_company',{p_workspace:id,p_reason:'Backup prévio solicitado antes da exclusão de empresa'});
   if(!data?.export_id)throw Error('Não foi possível gerar o backup. Nenhum dado foi excluído.');
   downloadBackup(data,name,id);
   backup={id,name,exportId:data.export_id,revision:preview.revision,until:Date.now()+5*60*1000};
   button.textContent='Confirmar exclusão definitiva';
   const actions=button.parentElement;
   const cancel=document.createElement('button');cancel.type='button';cancel.className='btn btn-sm btn-quiet';cancel.textContent='Cancelar';cancel.dataset.itCancel='delete';
   cancel.addEventListener('click',()=>{backup=null;button.textContent='Excluir';cancel.remove();});actions?.querySelector('[data-it-cancel]')?.remove();actions?.append(cancel);
   flash('Backup gerado. Confira o arquivo e confirme a exclusão definitiva.');
   return;
  }
  try{await rpc('detailnow_admin_delete_company',{p_workspace:id,p_confirm_name:name,p_export_id:backup.exportId,p_confirm_delete:true});}
  catch(error){backup=null;button.textContent='Excluir';button.parentElement?.querySelector('[data-it-cancel]')?.remove();throw Error(error.message||'Exclusão não concluída. Gere um novo backup.');}
  backup=null;await finish('Empresa excluída.');
 }
 document.addEventListener('DOMContentLoaded',()=>{
  install();setupPanel();
  if(!window.supabase?.createClient)return;
  // Reuse the dashboard's Supabase instance to avoid competing token refreshes and anonymous RPCs.
  client=window.__detailnowAdminClient || window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const notice=sessionStorage.getItem('it-admin-notice');if(notice){sessionStorage.removeItem('it-admin-notice');flash(notice);}
  const rows=$('companyRows');if(rows){new MutationObserver(addDeleteButtons).observe(rows,{childList:true});addDeleteButtons();}
  document.addEventListener('it-admin-refreshed',event=>paintCompanies(event.detail?.companies||[]));document.addEventListener('it-admin-ready',refreshSetup);refreshSetup();setInterval(()=>{if(!document.hidden)refreshSetup();},12000);window.addEventListener('focus',refreshSetup);
 });
 document.addEventListener('click',event=>{
  if(event.target.closest('button[data-action="status"]')){backup=null;document.querySelectorAll('[data-it-action="delete"]').forEach(b=>b.textContent='Excluir');document.querySelectorAll('[data-it-cancel]').forEach(b=>b.remove());return;}
  const button=event.target.closest('button[data-it-action="delete"],button[data-it-action="reset-password"]');if(!button||button.disabled)return;
  event.preventDefault();event.stopImmediatePropagation();
  perform(()=>button.dataset.itAction==='reset-password'?resetAccount(button):deleteCompany(button));
 },true);
})();