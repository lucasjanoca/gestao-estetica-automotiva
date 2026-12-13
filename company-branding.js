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
 #app .it-company-heading{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:0 0 20px;padding:22px 24px;background:linear-gradient(112deg,#142e4d,#0e1e32 75%);border:1px solid #315575;border-radius:18px;box-shadow:0 10px 26px #0003;min-width:0}
 #app .it-company-identity{display:flex;align-items:center;gap:18px;min-width:0;flex:1}
 .it-company-logo,.it-logo-preview{flex-shrink:0;display:grid;place-items:center;overflow:hidden;width:80px;height:80px;border:1px solid #4e7aa9;border-radius:17px;background:#0a192c;color:#eaf5ff;font-size:27px;font-weight:800;letter-spacing:.03em}
 .it-company-logo img,.it-logo-preview img,.it-sidebar-logo img{width:100%;height:100%;object-fit:contain;display:block;padding:5px}
 #app .it-company-copy{min-width:0;flex:1}
 #app .it-company-eyebrow{display:block;font-size:11px;font-weight:800;letter-spacing:.15em;color:#91bded;margin-bottom:7px}
 #app .it-company-name{font-size:clamp(24px,3.1vw,38px);line-height:1.15;margin:0;color:#f6faff!important;-webkit-text-fill-color:#f6faff!important;background:none!important;background-clip:border-box!important;opacity:1!important;filter:none!important;text-shadow:none!important;letter-spacing:-.025em;overflow-wrap:anywhere;white-space:normal}
 #app .it-company-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center;flex-shrink:0}
 #sidebarCompany{color:#f2f7ff!important;-webkit-text-fill-color:#f2f7ff!important;opacity:1!important;overflow-wrap:anywhere}
 .sidebar-user .it-sidebar-logo{overflow:hidden;border-radius:10px;flex-shrink:0;color:#eaf5ff;font-weight:800;display:grid;place-items:center}
 .it-sidebar-logo img{padding:2px}
 .it-brand-dialog{background:#102137;color:#eaf5ff;border:1px solid #345878;border-radius:18px;width:min(450px,calc(100% - 24px));max-height:calc(100dvh - 30px);overflow:auto;padding:22px;box-shadow:0 20px 70px #0009}
 .it-brand-dialog::backdrop{background:#020914d9}.it-brand-dialog h2{font-size:22px;margin:0 0 14px}
 .it-brand-dialog p{line-height:1.5;color:#c0d1e3;font-size:13px}.it-brand-dialog label{display:block;font-size:13px;font-weight:700;margin:14px 0 6px}
 .it-brand-dialog input[type=file]{display:block;width:100%;min-width:0;padding:10px;background:#091626;border:1px solid #345878;border-radius:9px;color:#eaf5ff}
 .it-brand-dialog .it-logo-preview{width:100px;height:100px;margin:12px auto}.it-brand-dialog .it-dialog-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
 .it-brand-dialog .it-dialog-feedback{min-height:18px;overflow-wrap:anywhere}.it-brand-dialog button:disabled{opacity:.5;cursor:not-allowed}
 @media(max-width:760px){#app .it-company-heading{align-items:stretch;flex-direction:column;padding:17px;gap:14px}#app .it-company-identity{gap:12px}.it-company-logo{width:60px;height:60px;font-size:22px}#app .it-company-actions{justify-content:flex-start}#app .it-company-name{font-size:clamp(21px,5.5vw,30px)}}
 `;
 document.head.append(style);
 function decorate(){
  const app=document.getElementById('app');
  const avatar=document.querySelector('.sidebar-user .avatar');
  if(avatar){avatar.classList.add('it-sidebar-logo');mark(avatar,currentLogo(),companyName()||'InfoTech');}
  if(!CLOUD.active||page!=='dashboard'||!app)return;
  const previous=app.querySelector('.page-heading');
  if(!previous)return;
  const header=document.createElement('section');header.className='it-company-heading';header.setAttribute('aria-label','Visão geral da empresa');
  const identity=document.createElement('div');identity.className='it-company-identity';
  const logo=document.createElement('div');logo.className='it-company-logo';mark(logo,currentLogo(),companyName());
  const copy=document.createElement('div');copy.className='it-company-copy';
  const label=document.createElement('span');label.className='it-company-eyebrow';label.textContent='VISÃO GERAL';
  const name=document.createElement('h1');name.className='it-company-name';name.textContent=companyName();
  copy.append(label,name);identity.append(logo,copy);
  const actions=document.createElement('div');actions.className='it-company-actions';
  if(owner()){const edit=document.createElement('button');edit.type='button';edit.className='btn btn-outline';edit.dataset.companyBrand='edit';edit.textContent='Personalizar logo';actions.append(edit);}
  const oldActions=previous.querySelector('.heading-actions');
  if(oldActions)while(oldActions.firstChild)actions.append(oldActions.firstChild);
  header.append(identity,actions);previous.replaceWith(header);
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