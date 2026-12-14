/* InfoTech.io | static loader for compact application build. */
(async()=>{
 async function text(file){const response=await fetch(file,{cache:'no-cache',signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Arquivo do aplicativo não encontrado: '+file);return response.text()}
 function showLoadFailure(message){document.getElementById('itAppBoot')?.remove();const root=document.querySelector('#authRoot');if(!root)return;root.replaceChildren();const status=document.createElement('p');status.setAttribute('role','alert');status.textContent=message;const retry=document.createElement('button');retry.type='button';retry.textContent='Tentar novamente';retry.addEventListener('click',()=>location.reload());root.append(status,retry);}
 async function unpack(base64){const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}
 try{
  const extras=Promise.all(['infotech-custom.js','admin-extension.js','infotech-release.js','logo-fix.js','ui-fixes.js','menu-dismiss.js','managed-access.js','company-branding.js','report-chart.js'].map(text));extras.catch(()=>{});
  const [css,parts]=await Promise.all([text('style.b64').then(unpack),Promise.all(['code-1.b64','code-2.b64','code-3.b64'].map(text))]);const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);
  let source=await unpack(parts.join(''));
  source=source
    .replace('CLOUD.init();','queueMicrotask(()=>CLOUD.init());')
    .replace('const {data,error}=await this.client.auth.getUser();','const session=await this.client.auth.getSession(); if(!session.data?.session){this.show();return;} const {data,error}=await this.client.auth.getUser();')
    .replace('notice(`Empresa ${match.name} conectada. Dados isolados no Supabase.`);','')
    .replace('<label>E-mail<input name="email" type="email" autocomplete="email" required placeholder="voce@empresa.com"></label>','<label>ID do usuário<input name="email" type="text" autocomplete="username" required placeholder="Digite seu ID"></label>')
    .replace('<p class="auth-help">Ao criar a conta, talvez seja necessário confirmar seu e-mail. Os dados de cada empresa são acessíveis apenas por usuários autorizados.</p>','')
    .replace('<button class="link-button" data-cloud-action="forgot">Esqueci minha senha</button>','<a class="link-button it-login-help" href="https://www.instagram.com/infotech.io/" target="_blank" rel="noopener noreferrer">Esqueci minha senha</a>')
    .replace("CLOUD.show('Você saiu da conta com segurança.');","CLOUD.show();")
    .replace('<div class="note">Os números seguem os registros lançados. Um serviço não pago entra em <b>“a receber”</b> e só aumenta o caixa quando o pagamento é registrado. O saldo exibido não inclui saldo bancário anterior nem apura lucro contábil.</div>','')
    .replace('<div class="note info-note mt-16">A mensagem ao cliente é apenas preparada no WhatsApp. O envio exige confirmação manual e o telefone precisa estar cadastrado.</div>','')
    .replaceAll('DetailNow by InfoTech.io','InfoTech.io')
    .replaceAll('DetailNow • by InfoTech.io','InfoTech.io • Gestão automotiva')
    .replaceAll('RELATÓRIO DETAILNOW','RELATÓRIO INFOTECH.IO')
    .replaceAll('DETAILNOW / INFOTECH.IO','INFOTECH.IO / GESTÃO AUTOMOTIVA')
    .replaceAll('O link precisa voltar para este endereço do DetailNow.','O link precisa voltar para este endereço do sistema.');
  const extensions=await extras;
  const url=URL.createObjectURL(new Blob([[source,...extensions].join('\n;\n')],{type:'text/javascript'}));
  const script=document.createElement('script');script.src=url;
  script.onload=()=>URL.revokeObjectURL(url);
  script.onerror=()=>{URL.revokeObjectURL(url);showLoadFailure('Não foi possível abrir o sistema.');};
  document.head.appendChild(script);
 }catch(error){console.error(error);showLoadFailure('Não foi possível carregar o sistema. Confira sua conexão.')}
})();