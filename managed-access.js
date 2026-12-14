/* InfoTech.io — account access without real email. Existing legacy Auth is preserved.
   Managed accounts receive an application session, never a shared Supabase Auth token. */
(() => {
 'use strict';
 const sessionKey='infotech-detailnow-code-session-v1';
 let managed=null, legacyClient=null, checking=false, logging=false, askPassword=false, lastID='';
 const root=()=>document.getElementById('authRoot');
 const endpoint=window.DETAILNOW_CONFIG.supabaseUrl+'/functions/v1/detailnow-code-access';
 const key=window.DETAILNOW_CONFIG.supabasePublishableKey;
 const readToken=()=>{try{return sessionStorage.getItem(sessionKey)||'';}catch(_){return '';}};
 const remember=token=>{try{if(token)sessionStorage.setItem(sessionKey,token);else sessionStorage.removeItem(sessionKey);}catch(_){}};
 async function call(action,fields={}){
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:key},body:JSON.stringify({action,...fields}),cache:'no-store'});
  let body;try{body=await response.json();}catch(_){throw Error('Resposta inválida do servidor.');}
  if(!response.ok||!body?.ok){const error=Error(body?.error||'Não foi possível concluir.');error.status=response.status;throw error;}
  return action==='login'?body:body.data;
 }
 const rpcNames={detailnow_is_platform_admin:'is_admin',detailnow_load_state:'load_state',detailnow_save_state:'save_state',detailnow_team:'team',detailnow_restore_state:'restore_state'};
 async function wrapped(action,args={}){
  try{if(!managed?.token)throw Error('Entre novamente.');return {data:await call(action,{token:managed.token,args}),error:null};}
  catch(error){return {data:null,error};}
 }
 function adapter(){
  return {
   rpc(name,args={}){return rpcNames[name]?wrapped(rpcNames[name],args):Promise.resolve({data:null,error:Error('Operação não autorizada.')});},
   from(table){
    let workspace=null;
    const q={
     select(){return q;},order(){return q;},eq(name,value){if(name==='workspace_id')workspace=value;return q;},
     single(){return run();},then(resolve,reject){return run().then(resolve,reject);}
    };
    async function run(){
     if(table==='detailnow_workspaces')return wrapped('workspaces');
     if(table==='detailnow_memberships')return wrapped('memberships');
     if(table==='detailnow_state'&&workspace)return wrapped('load_state',{p_workspace:workspace});
     return {data:null,error:Error('Tabela não autorizada.')};
    }
    return q;
   },
   auth:{
    async getUser(){return {data:{user:managed?{id:managed.user_id,email:managed.login_code}:null},error:null};},
    async signOut(){
     try{if(managed?.token)await call('logout',{token:managed.token});}
     catch(error){if(error.status!==401&&error.status!==403)return {error};}
     managed=null;remember('');CLOUD.client=legacyClient;CLOUD.recovery=false;askPassword=false;lastID='';
     return {error:null};
    }
   }
  };
 }
 function ensureLegacy(){
  if(!legacyClient&&window.supabase?.createClient){
   legacyClient=window.supabase.createClient(window.DETAILNOW_CONFIG.supabaseUrl,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
   legacyClient.auth.onAuthStateChange?.(event=>{if(!managed&&event==='PASSWORD_RECOVERY'){CLOUD.recovery=true;CLOUD.show('Escolha uma nova senha.');}});
  }
  return legacyClient;
 }
 function clearManaged(message){
  managed=null;remember('');CLOUD.client=ensureLegacy();CLOUD.user=null;CLOUD.active=false;CLOUD.workspace=null;CLOUD.workspaces=[];CLOUD.roleByWorkspace={};CLOUD.recovery=false;CLOUD.resetMode=false;CLOUD.blocked=false;CLOUD.pendingCount=0;db=emptyData();page='dashboard';q='';filter='all';closeModal();CLOUD.refreshUI();render();CLOUD.unlock();CLOUD.show(message||'Entre novamente.');
 }
 async function activate(session,token){
  managed={...session,token:session.token||token};remember(managed.token);askPassword=false;lastID='';
  CLOUD.client=adapter();CLOUD.user={id:managed.user_id,email:managed.login_code};CLOUD.isPlatformAdmin=false;
  CLOUD.active=false;CLOUD.workspace=null;CLOUD.workspaces=[];CLOUD.roleByWorkspace={};CLOUD.recovery=!!managed.pending;CLOUD.resetMode=false;CLOUD.blocked=false;db=emptyData();
  if(managed.pending){CLOUD.refreshUI();render();CLOUD.show();return;}
  const workspace=session.workspace;
  if(workspace?.id&&workspace.status==='active'&&['owner','editor'].includes(workspace.role)){CLOUD.workspaces=[workspace];CLOUD.roleByWorkspace={[workspace.id]:workspace.role};await CLOUD.selectWorkspace(workspace.id);return;}
  await CLOUD.loadWorkspaces();
 }
 const oldInit=CLOUD.init.bind(CLOUD);
 CLOUD.init=async function(){
  const token=readToken();
  try{if(token){
   ensureLegacy();
   try{const session=await call('session',{token});await activate(session,token);return;}
   catch(error){
    if(error.status!==401&&error.status!==403){this.client=legacyClient;this.show('Não foi possível validar a sessão. Recarregue a página.');return;}
    clearManaged('Sua sessão expirou. Entre novamente.');return;
   }
  }
  await oldInit();legacyClient=this.client;
  }finally{document.getElementById('itAppBoot')?.remove();}
 };
 function showPassword(input){
  if(!input||input.parentElement?.classList.contains('it-password-field'))return;
  const wrap=document.createElement('span');wrap.className='it-password-field';input.before(wrap);wrap.append(input);
  const button=document.createElement('button');button.type='button';button.className='it-password-toggle';button.textContent='Mostrar';button.setAttribute('aria-label','Mostrar senha');button.setAttribute('aria-pressed','false');
  button.addEventListener('click',()=>{const visible=input.type==='password';input.type=visible?'text':'password';button.textContent=visible?'Ocultar':'Mostrar';button.setAttribute('aria-label',visible?'Ocultar senha':'Mostrar senha');button.setAttribute('aria-pressed',String(visible));});
  wrap.append(button);
 }
 // A pending session cannot access business data or set a password without approval.
 const activationParts=id=>/^([a-z0-9][a-z0-9-]{2,47})~([0-9a-f]{36})$/i.exec(id.trim());
 const authLock=CLOUD.lock.bind(CLOUD);
 CLOUD.lock=function(message){if(!this.blocked&&this.pendingCount===0&&/^(Conectando com o Supabase|Carregando dados desta empresa|Validando seu acesso|Protegendo sua conta)/.test(message||'')&&(logging||root()?.querySelector('#cloudLogin,#cloudPassword')||document.getElementById('itAppBoot')))return;return authLock(message);};
 function startButton(form,label){const button=form.querySelector('button[type="submit"]');if(!button)return()=>{};const original=button.textContent;button.disabled=true;button.textContent=label;form.setAttribute('aria-busy','true');return()=>{if(button.isConnected){button.disabled=false;button.textContent=original;form.removeAttribute('aria-busy');}};}
 const oldShow=CLOUD.show.bind(CLOUD);
 CLOUD.show=function(message=''){
  if(managed?.pending)this.recovery=true;
  oldShow(message==='Você saiu da conta com segurança.'?'':message);
  const panel=root()?.querySelector('.auth-panel');
  if(!panel)return;
  const login=panel.querySelector('#cloudLogin');
  if(login){
   window.DetailnowWarmHumanCheck?.();
   const field=login.elements.email;const label=field.closest('label');
   if(label)label.firstChild.textContent='ID do usuário';
   field.type='text';field.autocomplete='username';field.placeholder='Digite seu ID';field.maxLength=254;field.spellcheck=false;field.autocapitalize='none';
   panel.querySelectorAll('.google-divider,[data-cloud-action="google"],[data-cloud-action="forgot"],.auth-help,.it-login-help').forEach(el=>el.remove());
   const help=document.createElement('a');help.href='https://www.instagram.com/infotech.io/';help.target='_blank';help.rel='noopener noreferrer';help.className='link-button it-login-help';help.textContent='Esqueci minha senha';login.after(help);
   const password=login.elements.password;const passwordLabel=password.closest('label');showPassword(password);
   const submit=login.querySelector('button[type="submit"]');
   password.minLength=6;password.maxLength=100;
   field.value=lastID;
   const sync=()=>{const activation=!!activationParts(field.value);const needs=askPassword&&!activation;password.required=needs;if(submit)submit.textContent=needs?'Entrar':'Continuar';if(passwordLabel)passwordLabel.style.display=needs?'':'none';if(!needs)password.value='';};
   field.addEventListener('input',()=>{if(field.value.trim()!==lastID){askPassword=false;lastID=field.value.trim();}sync();});sync();
   field.placeholder='Digite seu ID';
  }
  const pw=panel.querySelector('#cloudPassword');
  if(pw&&managed?.pending){
   const password=pw.elements.password;const label=password.closest('label');if(label)label.firstChild.textContent='Crie sua senha pessoal';password.autocomplete='new-password';password.minLength=6;password.maxLength=100;password.placeholder='Pelo menos 6 caracteres';
   const confirmLabel=document.createElement('label');confirmLabel.textContent='Confirme sua senha';const confirmInput=document.createElement('input');confirmInput.type='password';confirmInput.name='confirmPassword';confirmInput.required=true;confirmInput.autocomplete='new-password';confirmInput.minLength=6;confirmInput.maxLength=100;confirmLabel.append(confirmInput);const submit=pw.querySelector('button[type="submit"]');submit.textContent='Salvar minha senha e entrar';submit.before(confirmLabel);showPassword(password);showPassword(confirmInput);
   const security=document.createElement('p');security.className='it-setup-status';security.setAttribute('role','status');security.style.cssText='font-size:12px;line-height:1.5;margin:10px 0;color:#b5c9df';pw.insertBefore(security,submit);syncSetupApproval();
   const cancel=document.createElement('button');cancel.type='button';cancel.className='btn btn-outline';cancel.dataset.cloudAction='logout';cancel.textContent='Sair';pw.append(cancel);
  }
 };
 function syncSetupApproval(){const form=root()?.querySelector('#cloudPassword');if(!form||!managed?.pending)return;const status=form.querySelector('.it-setup-status'),button=form.querySelector('button[type="submit"]');if(button)button.disabled=!managed.setup_approved||logging;if(status){status.hidden=!!managed.setup_approved;status.style.display=managed.setup_approved?'none':'';status.textContent=managed.setup_approved?'':`Confirmação de segurança necessária para proteger os dados existentes. Referência: ${managed.setup_ref||'—'}.`;}}
 const oldLogin=CLOUD.login.bind(CLOUD);
 CLOUD.login=async function(form){
  if(logging||!form.reportValidity())return;
  const input=form.elements.email.value.trim();const activation=activationParts(input);const code=activation?activation[1].toLowerCase():input.toLowerCase(),password=activation?activation[2].toLowerCase():form.elements.password.value;
  // Compatibility for existing accounts: the same ID field also accepts their old email.
  if(code.includes('@')){lastID=input;if(!password){askPassword=true;this.show();return;}this.client=ensureLegacy();logging=true;const end=startButton(form,'Entrando…');try{return await oldLogin(form);}finally{logging=false;end();}}
  if(!/^[a-z0-9][a-z0-9-]{2,47}$/.test(code)){this.show('Informe um usuário válido.');return;}
  lastID=input;
  // New empty companies may set their password immediately; existing customer data remains protected.
  logging=true;const end=startButton(form,'Entrando…');
  try{const turnstileToken=await window.DetailnowHumanCheck(form);const session=await call('login',{code,password,turnstileToken});if(activation&&!session.pending){try{await call('logout',{token:session.token});}catch(_){}throw Error('Este ID de ativação não está mais válido. Entre com seu usuário e sua senha.');}await activate(session,session.token);}
  catch(error){if(!activation&&!password&&error.status===401){askPassword=true;lastID=input;this.show('');root()?.querySelector('#cloudLogin input[name="password"]')?.focus();}else this.show((error.message||'Falha no acesso.').replace(/Senha temporária expirada/gi,'ID de ativação expirado'));}
  finally{logging=false;end();this.unlock();syncSetupApproval();}
 };
 const oldChange=CLOUD.changePassword.bind(CLOUD);
 CLOUD.changePassword=async function(form){
  if(!managed)return oldChange(form);
  if(logging||!form.reportValidity())return;
  if(!managed.setup_approved){syncSetupApproval();return;}
  const password=form.elements.password.value;
  if(password!==form.elements.confirmPassword?.value){this.show('As senhas precisam ser iguais.');return;}
  if(Array.from(password).length<6||Array.from(password).length>100){this.show(Array.from(password).length<6?'Escolha uma senha com pelo menos 6 caracteres.':'A senha pode ter até 100 caracteres.');return;}
  logging=true;const end=startButton(form,'Entrando…');
  try{
   const result=await call('change_password',{token:managed.token,args:{password}});
   await activate(result,result.token);notice('Senha atualizada com sucesso.');
  }catch(error){this.show(error.message||'Não foi possível alterar a senha.');}
  finally{logging=false;end();this.unlock();syncSetupApproval();}
 };
 async function checkSession(){
  if(checking||logging||!managed?.token)return;
  checking=true;const token=managed.token;
  try{const session=await call('session',{token});if(managed?.token===token&&managed.pending){managed.setup_approved=session.setup_approved;managed.setup_ref=session.setup_ref;syncSetupApproval();}}
  catch(error){if(managed?.token===token&&(error.status===401||error.status===403))clearManaged('Seu acesso foi encerrado. Entre novamente ou fale com a InfoTech.io.');}
  finally{checking=false;}
 }
 window.addEventListener('focus',checkSession);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession();});
 setInterval(()=>{if(!document.hidden&&managed?.pending&&!managed.setup_approved)checkSession();},3500);
 setInterval(()=>{if(!document.hidden&&!managed?.pending)checkSession();},60000);
 const style=document.createElement('style');style.textContent='.it-password-field{display:flex;align-items:center;position:relative;width:100%}.it-password-field input{width:100%;padding-right:82px!important}.it-password-toggle{position:absolute;right:9px;top:50%;transform:translateY(-50%);background:transparent;border:0;color:#8abfff;padding:7px 6px;font-size:12px;font-weight:700;cursor:pointer}.it-password-toggle:focus-visible{outline:2px solid #8abfff;border-radius:5px}.it-login-help{display:block;text-decoration:none!important} .it-login-help{font-size:12px;color:#b5c9df;margin:15px 0 4px;text-align:center}.auth-panel .link-button{margin-top:7px;display:block;text-align:center;width:100%}.auth-panel #cloudPassword label{display:grid;gap:6px}';document.head.append(style);
})();
