/* InfoTech.io | correções do painel: criação segura e exclusão com exportação. */
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[c]));
 const url = 'https://yncspxfsvlqdnodlsosb.supabase.co';
 const key = 'sb_publishable_jALAHHuvrV5oxj2mugWTCQ_stD_vFyN';
 let client, working = false, backup = null;
 const style = document.createElement('style');
 style.textContent = `#companyForm,#staffForm{display:none!important}.it-access{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-bottom:24px}.it-access form{margin-top:12px}.it-help{font-size:12px;color:#c4d7ee;margin-top:12px}.it-credentials{width:min(520px,calc(100% - 24px));color:#edf5ff;overflow-wrap:anywhere;max-height:90vh;overflow:auto}.it-credentials::backdrop{background:#020811c9}.it-credentials strong{display:block;padding:10px;background:#071321;border-radius:8px;user-select:all;font-family:monospace;font-size:15px}.it-credentials p{margin:12px 0}.it-credentials .actions{margin-top:18px}.it-danger{background:#421f2a!important;border-color:#b35c71!important;color:#ffe1e7!important}@media(max-width:760px){.it-access{grid-template-columns:1fr}.it-access .card{padding:16px}}`;
 document.head.appendChild(style);
 const flash = (text, error = false) => { $('feedback').innerHTML = `<div class="note ${error?'error':'success'}">${escapeHtml(text)}</div>`; };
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
  if(!data?.login_code||!data?.temporary_password)throw Error('Credenciais não retornadas.');
  const dialog=document.createElement('dialog');dialog.className='card it-credentials';dialog.setAttribute('aria-label','Credenciais temporárias');
  const heading=document.createElement('h3');heading.textContent=title;
  const info=document.createElement('p');info.textContent='Entregue as credenciais por um canal seguro. A senha vale 72 horas e deve ser alterada no primeiro acesso.';
  const code=document.createElement('p');const codeLabel=document.createElement('small');codeLabel.textContent='ID do usuário';const codeValue=document.createElement('strong');codeValue.textContent=data.login_code;code.append(codeLabel,codeValue);
  const pass=document.createElement('p');const passLabel=document.createElement('small');passLabel.textContent='Senha temporária';const passValue=document.createElement('strong');passValue.textContent=data.temporary_password;pass.append(passLabel,passValue);
  const note=document.createElement('small');note.setAttribute('role','status');
  const actions=document.createElement('div');actions.className='actions';
  const copy=document.createElement('button');copy.type='button';copy.className='btn btn-primary';copy.textContent='Copiar credenciais';
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText('ID do usuário: '+data.login_code+'\nSenha temporária: '+data.temporary_password);note.textContent='Credenciais copiadas.';}catch(_){note.textContent='Selecione e copie os dados manualmente.';}});
  const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='Concluir';close.onclick=()=>{dialog.close();};
  actions.append(copy,close);dialog.append(heading,info,code,pass,note,actions);document.body.append(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();data.temporary_password='';location.reload();},{once:true});dialog.showModal();
 }
 function normalizeCode(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);}
 function finish(text) {sessionStorage.setItem('it-admin-notice',text); location.reload();}
 async function perform(fn) {
  if(working)return;
  working=true;
  document.querySelectorAll('[data-it-submit],[data-it-action]').forEach(b=>b.disabled=true);
  try {await authorized();await fn();} catch(error){flash(error?.message || 'Não foi possível concluir.',true);}
  finally {working=false;document.querySelectorAll('[data-it-submit],[data-it-action]').forEach(b=>b.disabled=false);}
 }
 const forms = `<section class="it-access" id="itAccess"><article class="card"><div class="eyebrow">CADASTRO DE EMPRESAS</div><h3>Nova empresa e proprietário</h3><form id="itCompanyForm"><label>Nome do estabelecimento<input name="name" required minlength="2" maxlength="90" placeholder="Ex.: Oliveira Estética Automotiva"></label><label>ID do usuário<input name="code" required minlength="3" maxlength="48" pattern="[a-z0-9][a-z0-9\\-]{2,47}" autocomplete="off" placeholder="oliveira-estetica"></label><button data-it-submit class="btn btn-primary" type="submit">Criar empresa e conta</button></form><p class="it-help">Sem e-mail. A senha temporária será gerada automaticamente e deverá ser alterada no primeiro acesso.</p></article><article class="card"><div class="eyebrow">EQUIPE</div><h3>Cadastrar funcionário</h3><form id="itStaffForm"><label>Estabelecimento<select id="itStaffCompany" name="workspace" required></select></label><label>Nome do funcionário<input name="name" required minlength="2" maxlength="90" autocomplete="off" placeholder="Nome do funcionário"></label><label>ID do usuário<input name="code" required minlength="3" maxlength="48" pattern="[a-z0-9][a-z0-9\\-]{2,47}" autocomplete="off" placeholder="oliveira-joao"></label><button data-it-submit class="btn btn-primary" type="submit">Criar funcionário</button></form><p class="it-help">A conta individual fica vinculada somente à empresa selecionada e exige troca de senha.</p></article></section>`;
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
  $('itStaffCompany')?.addEventListener('focus',()=>{loadCompanies().catch(()=>{});});
 }
 async function loadCompanies(){
  await authorized();
  const {companies=[]} = await rpc('detailnow_admin_overview');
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
   status.parentElement?.appendChild(button);
  }
 }
 async function resetAccount(button){
  const user_id=button.dataset.user,workspace_id=button.dataset.workspace;
  if(!user_id||!workspace_id)throw Error('Conta inválida.');
  if(button.dataset.managed==='true'){
   if(!confirm('Redefinir a senha desta conta? As sessões atuais serão encerradas.'))return;
   showCredentials(await managed('admin_reset',{user_id,workspace_id}),'Senha redefinida');return;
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
  const id=button.dataset.workspace,name=button.dataset.company;
  if(!id||!name)throw Error('Empresa inválida. Atualize a página.');
  const preview=await rpc('detailnow_admin_delete_preview',{p_workspace:id});
  if(preview.status!=='suspended')throw Error('Primeiro clique em Suspender para bloquear o acesso. Depois clique em Excluir para fazer o backup e confirmar a exclusão definitiva.');
  if(!backup || backup.id!==id || backup.revision!==preview.revision){
   backup=null;
   const okay=confirm(`Excluir ${name}? Antes da exclusão definitiva, será exportada uma cópia com ${preview.clients} clientes, ${preview.orders} atendimentos, ${preview.members} usuários vinculados e ${preview.backups} backups. A conta de login será mantida no Supabase compartilhado. Deseja gerar a cópia?`);
   if(!okay)return;
   const data=await rpc('detailnow_admin_export_company',{p_workspace:id,p_reason:'Backup prévio solicitado antes da exclusão de empresa'});
   if(!data?.export_id)throw Error('A exportação não foi confirmada pelo servidor. Nenhum dado foi excluído.');
   downloadBackup(data,name,id);
   backup={id,name,exportId:data.export_id,revision:preview.revision};
   button.textContent='Confirmar exclusão';
   flash('O backup foi preparado para download. Confira se o arquivo JSON foi salvo. Somente depois clique em “Confirmar exclusão” para continuar.');
   return;
  }
  const entered=prompt(`EXCLUSÃO DEFINITIVA de ${name}. Confirme que salvou o backup e digite exatamente o nome da empresa:`, '');
  if(entered===null)return;
  if(entered.trim()!==name)throw Error('Nome diferente. A empresa permanece intacta.');
  if(!confirm(`Última confirmação: APAGAR DEFINITIVAMENTE os dados de ${name}? Esta operação não pode ser desfeita no painel. O arquivo de backup deve estar salvo.`))return;
  try {await rpc('detailnow_admin_delete_company',{p_workspace:id,p_confirm_name:name,p_export_id:backup.exportId,p_confirm_delete:true});}
  catch(error){backup=null;button.textContent='Excluir';throw Error(`${error.message} Nenhum dado foi excluído por esta tentativa; gere um backup atualizado antes de tentar novamente.`);}
  backup=null;finish('A empresa foi excluída definitivamente após exportação e confirmação. A conta de login no Supabase compartilhado foi preservada.');
 }
 document.addEventListener('DOMContentLoaded',()=>{
  install();
  if(!window.supabase?.createClient)return;
  // Reuse the dashboard's Supabase instance to avoid competing token refreshes and anonymous RPCs.
  client=window.__detailnowAdminClient || window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const notice=sessionStorage.getItem('it-admin-notice');if(notice){sessionStorage.removeItem('it-admin-notice');flash(notice);}
  const rows=$('companyRows');if(rows){new MutationObserver(addDeleteButtons).observe(rows,{childList:true});addDeleteButtons();}
  loadCompanies().catch(()=>{});
  client.auth.onAuthStateChange((event,session)=>{if(session)setTimeout(()=>loadCompanies().catch(()=>{}),150);});
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-it-action="delete"],button[data-it-action="reset-password"]');if(!button)return;
  event.preventDefault();event.stopImmediatePropagation();
  perform(()=>button.dataset.itAction==='reset-password'?resetAccount(button):deleteCompany(button));
 },true);
})();