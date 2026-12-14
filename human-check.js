(() => {
  'use strict';
  const key = '0x4AAAAAAGtaXgCELnOE4GFk';
  let loading;
  const pending = new Set();
  function load() {
    if (window.turnstile?.render) return Promise.resolve(window.turnstile);
    if (loading) return loading;
    loading = new Promise((resolve,reject) => {
      const tag = document.createElement('script');
      tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      tag.async = true;
      const fail = () => { clearTimeout(timer); tag.remove(); loading = undefined; reject(new Error('Não foi possível carregar a verificação de segurança.')); };
      const timer = setTimeout(fail,15000);
      tag.onload = () => { clearTimeout(timer); window.turnstile?.render ? resolve(window.turnstile) : fail(); };
      tag.onerror = fail;
      document.head.append(tag);
    });
    return loading;
  }
  window.DetailnowWarmHumanCheck=()=>{load().catch(()=>{});};
  window.DetailnowHumanCheck = async form => {
    const kind = 'login';
    if (!form || pending.has(kind)) throw new Error('Verificação de segurança indisponível ou em andamento.');
    pending.add(kind);
    let host,widget,api;
    try {
      api = await load();
      host = document.createElement('div');
      host.setAttribute('aria-label','Verificação de segurança');
      const submit = form.querySelector('button[type="submit"]');
      if (submit) submit.before(host); else form.append(host);
      return await new Promise((resolve,reject) => {
        let done = false;
        const finish = (error,token) => {
          if (done) return;
          done = true; clearTimeout(timer);
          error ? reject(error) : resolve(token);
        };
        const fail = () => finish(new Error('Não foi possível concluir a verificação. Tente novamente.'));
        const timer = setTimeout(fail,90000);
        try {
          widget = api.render(host,{sitekey:key,action:'detailnow_login',appearance:'interaction-only',size:'flexible',callback:token => {
            if (typeof token !== 'string' || !token || token.length>2048) return fail();
            finish(null,token);
          },'error-callback':fail,'expired-callback':fail,'timeout-callback':fail});
        } catch(e) { finish(e); }
      });
    } finally {
      try { if (widget !== undefined) api.remove(widget); } catch {}
      host?.remove(); pending.delete(kind);
    }
  };
})();
