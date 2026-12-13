/* InfoTech.io — identidade visual por empresa, sincronizada no workspace. */
(() => {
 'use strict';
 const owner=()=>CLOUD.active&&CLOUD.roleByWorkspace?.[CLOUD.workspace?.id]==='owner';
 const logoValid=value=>typeof value==='string'&&value.length<=120000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
 const currentLogo=()=>CLOUD.active&&logoValid(db.companyLogo)?db.companyLogo:'';
 const companyName=()=>CLOUD.active?String(CLOUD.workspace?.name||'Minha empresa'):'';
 const initials=name=>String(name).trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR')||'IT';
 const mark=(container,logo,name)=>{
  container.replaceChildren();
  if(logoValid(logo)){
   const img=document.createElement('img');img.src=logo;img.alt='Logo de '+name;
   img.addEventListener('error',()=>{container.textContent=initials(name)},{once:true});
   container.append(img);
  }else container.textContent=initials(name);
 };
 const style=document.createElement('style');
 style.textContent=`
 .topbar .it-company-identity,#app .it-company-identity{display:flex;align-items:center;gap:11px;min-width:0;flex:1}
 .topbar .it-company-logo,#app .it-company-logo,.it-logo-preview{flex-shrink:0;display:grid;place-items:center;overflow:hidden;width:43px;height:43px;border:1px solid #4e7aa9;border-radius:11px;background:#0a192c;color:#eaf5ff;font-size:16px;font-weight:800;letter-spacing:.03em}
 .it-company-logo img,.it-logo-preview img,.it-sidebar-logo img{width:100%;height:100%;object-fit:contain;display:block;padding:3px}
 .topbar .it-company-copy,#app .it-company-copy{min-width:0;flex:1}
 .topbar .it-company-eyebrow,#app .it-company-eyebrow{display:block;font-size:10px;font-weight:700;letter-spacing:.09em;color:#a6c8eb;margin-bottom:3px}
 .topbar .it-company-name,#app .it-company-name{font-size:clamp(16px,2.1vw,25px);line-height:1.18;margin:0;color:#f6faff!important;-webkit-text-fill-color:#f6faff!important;background:none!important;opacity:1!important;filter:none!important;font-weight:800;letter-spacing:-.025em;overflow-wrap:anywhere;white-space:normal}
 body.it-company-connected .topbar .breadcrumbs,body.it-company-connected .topbar #topDate,body.it-company-connected .topbar #cloudButton,body.it-company-connected .topbar .top-new{display:none!important}
 #app .it-dashboard-tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin:0 0 18px;padding:15px 18px;border:1px solid #315575;border-radius:13px;background:#102137}
 #app .it-dashboard-date{font-size:14px;font-weight:650;color:#d7e7f9;white-space:normal;text-align:right}
 #app .it-dashboard-actions{margin-left:auto;justify-content:flex-end}
 body.it-company-dashboard .topbar .it-company-identity{display:none!important}
 @media(min-width:761px){body.it-company-dashboard .topbar{display:none!important}}
 @media(max-width:760px){#app .it-dashboard-actions .it-dashboard-date{flex:0 0 auto;font-size:12px;text-align:left}#app .it-dashboard-actions .btn{flex:0 1 auto}#app .it-dashboard-actions{justify-content:flex-start;margin-left:0}#app .it-company-name{font-size:clamp(15px,4.3vw,20px)}}
 #app .it-dashboard-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
 #app .it-dashboard-actions .top-new,#app .it-dashboard-actions #cloudButton{display:inline-flex!important}
 body.it-company-connected .topbar #cloudButton.it-on-other-page,body.it-company-connected .topbar .top-new.it-on-other-page{display:inline-flex!important}
 #sidebarCompany{color:#f2f7ff!important;-webkit-text-fill-color:#f2f7ff!important;opacity:1!important;overflow-wrap:anywhere}
 .sidebar-user .it-sidebar-logo{overflow:hidden;border-radius:10px;flex-shrink:0;color:#eaf5ff;font-weight:800;display:grid;place-items:center}
 .it-sidebar-logo img{padding:2px}
 .it-brand-dialog{background:#102137;color:#eaf5ff;border:1px solid #345878;border-radius:18px;width:min(450px,calc(100% - 24px));max-height:calc(100dvh - 30px);overflow:auto;padding:22px;box-shadow:0 20px 70px #0009}
 .it-brand-dialog::backdrop{background:#020914d9}.it-brand-dialog h2{font-size:22px;margin:0 0 14px}
 .it-brand-dialog p{line-height:1.5;color:#c0d1e3;font-size:13px}.it-brand-dialog label{display:block;font-size:13px;font-weight:700;margin:14px 0 6px}
 .it-brand-dialog input[type=file]{display:block;width:100%;min-width:0;padding:10px;background:#091626;border:1px solid #345878;border-radius:9px;color:#eaf5ff}
 .it-brand-dialog .it-logo-preview{width:100px;height:100px;margin:12px auto}.it-brand-dialog .it-dialog-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
 .it-brand-dialog .it-dialog-feedback{min-height:18px;overflow-wrap:anywhere}.it-brand-dialog button:disabled{opacity:.5;cursor:not-allowed}
 @media(max-width:760px){.topbar .it-company-logo{width:36px;height:36px;font-size:14px}.topbar .it-company-name{font-size:clamp(15px,4.3vw,20px)}.topbar .it-company-identity{gap:8px}#app .it-dashboard-tools{padding:12px;gap:10px}#app .it-dashboard-actions{width:100%}#app .it-dashboard-actions .btn{flex:1;justify-content:center;white-space:normal}body.it-company-connected .topbar .top-new.it-on-other-page{display:none!important}}

 #app .it-dashboard-fusion{min-width:0;margin:0 0 18px;border:1px solid #315575;border-radius:18px;background:radial-gradient(ellipse at 95% 0%,#214b783b,transparent 62%),linear-gradient(135deg,#142c49,#0c1c31 78%);box-shadow:0 10px 30px #02091435;overflow:hidden}
 #app .it-dashboard-fusion>.it-dashboard-tools{margin:0;padding:18px 24px;border:0;border-bottom:1px solid #547a9e38;border-radius:0;background:transparent;box-shadow:none;gap:16px}
 #app .it-dashboard-fusion>.hero{margin:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;padding:22px 24px 26px;min-width:0}
 #app .it-dashboard-fusion>.hero::before,#app .it-dashboard-fusion>.hero::after{display:none}
 #app .it-dashboard-fusion .it-company-logo{width:48px;height:48px;border-color:#597b9f;background:#0a192c}
 #app .it-dashboard-fusion .it-dashboard-date{color:#c0d5eb;font-size:13px}
 @media(max-width:760px){#app .it-dashboard-fusion{border-radius:14px}#app .it-dashboard-fusion>.it-dashboard-tools{padding:14px;gap:12px}#app .it-dashboard-fusion>.hero{padding:17px 14px 20px}#app .it-dashboard-fusion .it-company-logo{width:40px;height:40px}#app .it-dashboard-fusion .it-dashboard-actions{gap:7px}#app .it-dashboard-fusion .it-dashboard-actions .it-dashboard-date{flex:0 0 auto}#app .it-dashboard-fusion .it-dashboard-actions .btn{flex:1 1 auto;min-width:0}}

 `;
 document.head.append(style);
 function decorate(){
  const app=document.getElementById('app');
  const avatar=document.querySelector('.sidebar-user .avatar');
  if(avatar){avatar.classList.add('it-sidebar-logo');mark(avatar,currentLogo(),companyName()||'InfoTech');}
  const start=document.querySelector('.topbar-start');
  const topbar=document.querySelector('.topbar');
  const active=!!CLOUD.active;
  const dashboard=active&&page==='dashboard';
  document.body.classList.toggle('it-company-connected',active);
  document.body.classList.toggle('it-company-dashboard',dashboard);
  const topAccount=topbar?.querySelector('#cloudButton'),topNew=topbar?.querySelector('.top-new');
  topAccount?.classList.toggle('it-on-other-page',active&&!dashboard);
  topNew?.classList.toggle('it-on-other-page',active&&!dashboard);
  let identity=start?.querySelector('.it-company-identity');
  if(!active){identity?.remove();return;}
  if(start&&!identity){
   identity=document.createElement('div');identity.className='it-company-identity';
   const logo=document.createElement('div');logo.className='it-company-logo';
   const copy=document.createElement('div');copy.className='it-company-copy';
   const label=document.createElement('span');label.className='it-company-eyebrow';
   const name=document.createElement('strong');name.className='it-company-name';
   copy.append(label,name);identity.append(logo,copy);start.append(identity);
  }
  if(identity){
   mark(identity.querySelector('.it-company-logo'),currentLogo(),companyName());
   identity.querySelector('.it-company-name').textContent=companyName();
   identity.querySelector('.it-company-eyebrow').textContent=(document.getElementById('breadcrumb')?.textContent||'Visão geral').toLocaleUpperCase('pt-BR');
  }
  if(!dashboard||!app)return;
  const previous=app.querySelector('.page-heading');if(!previous)return;
  const tools=document.createElement('section');tools.className='it-dashboard-tools';tools.setAttribute('aria-label','Ações da visão geral');
  const date=document.createElement('span');date.className='it-dashboard-date';date.textContent=document.getElementById('topDate')?.textContent||new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
  const actions=document.createElement('div');actions.className='it-dashboard-actions';
  const logout=document.createElement('button');logout.type='button';logout.className='btn btn-outline';logout.dataset.cloudAction='logout';logout.textContent='Sair';
  actions.append(date,logout);
  if(topNew){const newOrder=topNew.cloneNode(true);newOrder.removeAttribute('id');actions.append(newOrder);}
  const dashboardIdentity=identity?.cloneNode(true);
  if(dashboardIdentity){mark(dashboardIdentity.querySelector('.it-company-logo'),currentLogo(),companyName());tools.append(dashboardIdentity);}
  tools.append(actions);
  const hero=app.querySelector('.hero');
  if(hero&&!previous.contains(hero)&&!hero.contains(previous)){
   const fusion=document.createElement('section');fusion.className='it-dashboard-fusion';fusion.setAttribute('aria-label','Visão geral da empresa');
   previous.replaceWith(fusion);fusion.append(tools,hero);
  }else previous.replaceWith(tools);
 }
 const previousRender=render;
 render=function(...args){const result=previousRender(...args);decorate();return result;};
 async function prepareLogo(file){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error('Escolha uma imagem PNG, JPG ou WebP de até 10 MB.');
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Não foi possível ler a imagem.'));reader.readAsDataURL(file);});
  {
   const img=new Image();img.src=dataUrl;await img.decode();
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>25000000)throw Error('A imagem é muito grande.');
   for(const size of [320,256,192,128]){
    const ratio=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    const context=canvas.getContext('2d');if(!context)throw Error('Não foi possível preparar a imagem.');
    context.drawImage(img,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/webp',.85);
    if(logoValid(data))return data;
   }
   throw Error('Não foi possível reduzir a imagem. Tente outra logo.');
  }
 }
 function editLogo(){
  if(!owner()||CLOUD.blocked||CLOUD.pendingCount>0||document.querySelector('.it-brand-dialog'))return;
  const workspace=CLOUD.workspace.id;const name=companyName();let draft=currentLogo(),busy=false,selection=0;
  const dialog=document.createElement('dialog');dialog.className='it-brand-dialog';dialog.setAttribute('aria-labelledby','it-company-logo-title');
  dialog.innerHTML='<h2 id="it-company-logo-title">Logo da empresa</h2><p>Envie sua própria logo. Ela ficará visível para a equipe neste estabelecimento.</p><div class="it-logo-preview"></div><label for="it-company-logo-file">Selecionar imagem</label><input id="it-company-logo-file" type="file" accept="image/png,image/jpeg,image/webp"><p class="it-dialog-feedback" role="status"></p><div class="it-dialog-actions"><button type="button" class="btn btn-primary" data-brand-save>Salvar logo</button><button type="button" class="btn btn-outline" data-brand-remove>Remover logo</button><button type="button" class="btn btn-outline" data-brand-cancel>Cancelar</button></div>';
  const preview=dialog.querySelector('.it-logo-preview'),input=dialog.querySelector('input'),feedback=dialog.querySelector('.it-dialog-feedback'),saveButton=dialog.querySelector('[data-brand-save]'),remove=dialog.querySelector('[data-brand-remove]'),cancel=dialog.querySelector('[data-brand-cancel]');
  const update=()=>{mark(preview,draft,name);saveButton.disabled=busy||draft===currentLogo();remove.disabled=busy||!draft;input.disabled=busy;};
  input.addEventListener('change',async()=>{const file=input.files?.[0];if(!file)return;const request=++selection;busy=true;feedback.textContent='Preparando imagem…';update();try{const data=await prepareLogo(file);if(request===selection&&dialog.isConnected){draft=data;feedback.textContent='Prévia pronta. Salve para aplicar.';}}catch(error){if(dialog.isConnected)feedback.textContent=error.message||'Não foi possível abrir a imagem.';}finally{if(request===selection&&dialog.isConnected){busy=false;update();}}});
  remove.addEventListener('click',()=>{if(busy)return;draft='';input.value='';feedback.textContent='As iniciais da empresa voltarão a aparecer.';update();});
  cancel.addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  saveButton.addEventListener('click',async()=>{
   if(busy||!owner()||CLOUD.workspace?.id!==workspace||CLOUD.blocked||CLOUD.pendingCount>0){feedback.textContent='Não foi possível salvar agora.';return;}
   busy=true;update();cancel.disabled=true;feedback.textContent='Salvando…';
   const old=db.companyLogo;db.companyLogo=draft;
   try{
    if(!save())throw Error('Não foi possível iniciar a sincronização.');
    await CLOUD.pending;
    if(CLOUD.blocked||!owner()||CLOUD.workspace?.id!==workspace)throw Error('A logo não foi confirmada pelo servidor. Confira a sincronização.');
    dialog.close();render();notice('Logo da empresa atualizada.');
   }catch(error){
    if(CLOUD.workspace?.id===workspace){if(old===undefined)delete db.companyLogo;else db.companyLogo=old;}
    feedback.textContent=error.message;
   }finally{if(dialog.isConnected){busy=false;cancel.disabled=false;update();}}
  });
  dialog.addEventListener('close',()=>{selection++;dialog.remove();},{once:true});
  document.body.append(dialog);update();dialog.showModal();
 }
 document.addEventListener('click',event=>{if(!event.target.closest('[data-company-brand="edit"]'))return;event.preventDefault();editLogo();});
 decorate();
})();