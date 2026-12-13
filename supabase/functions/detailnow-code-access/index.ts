import { createClient } from "npm:@supabase/supabase-js@2";
const origin="https://lucasjanoca.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info,x-supabase-client-platform,x-supabase-client-platform-version,x-supabase-client-runtime,x-supabase-client-runtime-version","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json; charset=utf-8"};
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const url=Deno.env.get("SUPABASE_URL")||"";
const publicKey=Deno.env.get("SUPABASE_ANON_KEY")||"";
const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const validCode=(v:unknown)=>typeof v==="string"&&/^[a-z0-9][a-z0-9-]{2,47}$/.test(v);
const random=()=>crypto.randomUUID().replaceAll("-","");
const deny=(error:string,status=400)=>response({ok:false,error},status);
const clientActions=new Set(["session","change_password","logout","workspaces","memberships","is_admin","load_state","save_state","team","restore_state"]);
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin")!==origin)return deny("Origem não autorizada.",403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return deny("Método inválido.",405);
 if(!url||!publicKey||!secret)return deny("Serviço indisponível.",503);
 let body:any;try{
  if(Number(req.headers.get("content-length")||0)>2200000)return deny("Solicitação muito grande.",413);
  const raw=await req.text();if(raw.length>2200000)return deny("Solicitação muito grande.",413);
  body=JSON.parse(raw);if(!body||typeof body!=="object"||Array.isArray(body))throw Error();
 }catch{return deny("Solicitação inválida.");}
 const admin=createClient(url,secret,opts);
 const action=String(body.action||"");
 try{
  if(action==="login"){
   if(!validCode(body.code)||typeof body.password!=="string"||Array.from(body.password).length>100)return deny("Usuário ou senha inválidos.",401);
   const token=body.turnstileToken;
   if(typeof token!=="string"||!token||token.length>2048)return deny("Confirme a verificação de segurança.",403);
   try{
    const {data:turnstileSecret,error:secretError}=await admin.rpc("detailnow_turnstile_secret");
    if(secretError||typeof turnstileSecret!=="string"||!turnstileSecret)return deny("Verificação indisponível. Tente novamente.",503);
    const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
     method:"POST",body:new URLSearchParams({secret:turnstileSecret,response:token}),signal:AbortSignal.timeout(8000)
    });
    if(!check.ok)return deny("Verificação indisponível. Tente novamente.",503);
    const verified=await check.json();
    if(verified.success!==true||verified.action!=="detailnow_login"||verified.hostname!==new URL(origin).hostname)return deny("Verificação de segurança inválida. Tente novamente.",403);
   }catch{return deny("Verificação indisponível. Tente novamente.",503);}
   const {data,error}=await admin.rpc("detailnow_code_login",{p_code:body.code,p_password:body.password});
   if(error)return deny("Não foi possível entrar. Tente novamente.",503);
   return response(data,data?.ok?200:401);
  }
  if(clientActions.has(action)){
   if(typeof body.token!=="string"||!/^[0-9a-f]{64}$/.test(body.token))return deny("Sessão inválida.",401);
   const args=body.args??{};
   if(typeof args!=="object"||Array.isArray(args))return deny("Argumentos inválidos.");
   const {data,error}=await admin.rpc("detailnow_code_dispatch",{p_token:body.token,p_action:action,p_args:args});
   if(error)return deny(error.code==="42501"?"Sessão expirada ou acesso não autorizado. Entre novamente.":String(error.message||"Não foi possível concluir.").slice(0,300),error.code==="42501"?403:400);
   return response({ok:true,data});
  }
  if(!["admin_create","admin_migrate","admin_reset"].includes(action))return deny("Operação inválida.");
  const bearer=req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if(!bearer)return deny("Entre como administrador.",401);
  const caller=createClient(url,publicKey,{...opts,global:{headers:{Authorization:"Bearer "+bearer}}});
  const {data:{user},error:authError}=await caller.auth.getUser(bearer);
  if(authError||!user)return deny("Sessão inválida.",401);
  const {data:allowed,error:permissionError}=await caller.rpc("detailnow_is_platform_admin");
  if(permissionError||allowed!==true)return deny("Acesso administrativo negado.",403);
  if(action==="admin_reset"){
   if(!uuid(body.user_id)||!uuid(body.workspace_id))return deny("Conta inválida.");
   const {data,error}=await caller.rpc("detailnow_code_admin_reset",{p_user:body.user_id,p_workspace:body.workspace_id});
   if(error)return deny(String(error.message||"Não foi possível redefinir.").slice(0,250));
   return response({ok:true,data});
  }
  if(!validCode(body.code))return deny("Usuário: 3 a 48 caracteres, letras minúsculas, números e hífen.");
  if(action==="admin_create"&&((typeof body.name!=="string")||body.name.trim().length<2||body.name.trim().length>90))return deny("Nome inválido.");
  if(body.workspace_id!=null&&!uuid(body.workspace_id))return deny("Empresa inválida.");
  if(action==="admin_migrate"&&(!uuid(body.user_id)||!uuid(body.workspace_id)))return deny("Conta inválida.");
  const {data:accounts,error:listError}=await caller.rpc("detailnow_code_admin_list");
  if(listError)return deny("Não foi possível verificar usuários.",503);
  if((accounts||[]).some((a:any)=>a.login_code===body.code))return deny("Esse nome de usuário já está em uso.",409);
  // The shadow identity has a random, undisclosed Auth password, no actual mailbox,
  // and is banned before membership is created. Only app-specific sessions leave the server.
  const email="shadow-"+random()+"@detailnow.invalid";
  const {data:created,error:createError}=await admin.auth.admin.createUser({email,password:random()+random(),email_confirm:true,app_metadata:{detailnow_shadow:true}});
  if(createError||!created?.user?.id)return deny("Não foi possível criar a identidade técnica.",503);
  const id=created.user.id;
  const {data:banned,error:banError}=await admin.auth.admin.updateUserById(id,{ban_duration:"87600h"});
  if(banError||!banned?.user){await admin.auth.admin.deleteUser(id);return deny("Não foi possível bloquear o acesso técnico. Nenhuma conta foi vinculada.",503);}
  const result=action==="admin_create"?
   await caller.rpc("detailnow_code_admin_register",{p_user:id,p_code:body.code,p_name:body.name.trim(),p_workspace:body.workspace_id??null}):
   await caller.rpc("detailnow_code_admin_migrate",{p_old:body.user_id,p_new:id,p_workspace:body.workspace_id,p_code:body.code});
  if(result.error){
   // Database errors roll back the registration; only delete if the list confirms no link.
   const check=await caller.rpc("detailnow_code_admin_list");
   if(!check.error&&!(check.data||[]).some((a:any)=>a.user_id===id))await admin.auth.admin.deleteUser(id);
   return deny(String(result.error.message||"Não foi possível vincular a conta.").slice(0,250));
  }
  return response({ok:true,data:result.data});
 }catch{return deny("Não foi possível concluir a operação.",503);}
});