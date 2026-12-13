-- Preserve historical identities while releasing logins of removed memberships.
ALTER TABLE detailnow_private.code_accounts ADD COLUMN retired_at timestamptz;
UPDATE detailnow_private.code_accounts c SET retired_at=clock_timestamp()
WHERE NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m WHERE m.user_id=c.user_id);
DELETE FROM detailnow_private.code_sessions s USING detailnow_private.code_accounts c WHERE s.user_id=c.user_id AND c.retired_at IS NOT NULL;
CREATE UNIQUE INDEX detailnow_code_accounts_live_login_uidx ON detailnow_private.code_accounts(login_code) WHERE retired_at IS NULL;
ALTER TABLE detailnow_private.code_accounts DROP CONSTRAINT code_accounts_login_code_key;

CREATE FUNCTION detailnow_private.retire_unlinked_code_account()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM detailnow_private.code_accounts c WHERE c.user_id=OLD.user_id AND c.retired_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m WHERE m.user_id=OLD.user_id) THEN
  UPDATE detailnow_private.code_accounts SET retired_at=clock_timestamp() WHERE user_id=OLD.user_id AND retired_at IS NULL;
  DELETE FROM detailnow_private.code_sessions WHERE user_id=OLD.user_id;
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION detailnow_private.retire_unlinked_code_account() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER detailnow_retire_unlinked_code_account AFTER DELETE ON public.detailnow_memberships
FOR EACH ROW EXECUTE FUNCTION detailnow_private.retire_unlinked_code_account();

-- Versioned bcrypt input keeps existing password hashes valid and avoids truncation at 72 bytes.
CREATE FUNCTION detailnow_private.code_password_matches(p_password text,p_hash text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF p_password IS NULL OR p_hash IS NULL THEN RETURN false; END IF;
 IF left(p_hash,3)='v2:' THEN
  RETURN extensions.crypt(encode(extensions.digest(p_password,'sha256'),'hex'),substr(p_hash,4))=substr(p_hash,4);
 END IF;
 IF octet_length(p_password)>72 THEN RETURN false; END IF;
 RETURN extensions.crypt(p_password,p_hash)=p_hash;
END $$;
REVOKE ALL ON FUNCTION detailnow_private.code_password_matches(text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.detailnow_code_login(p_code text,p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.code_accounts%ROWTYPE; v_code text:=lower(trim(coalesce(p_code,''))); valid boolean; v_bucket text;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF v_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR p_password IS NULL OR length(p_password)>100 OR length(p_password)<1 THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 v_bucket:=substr(encode(extensions.digest(v_code,'sha256'),'hex'),1,4);
 IF NOT detailnow_private.code_throttle('global',240) OR NOT detailnow_private.code_throttle('login:'||v_bucket,8) THEN RETURN '{"ok":false,"error":"Muitas tentativas. Tente novamente em alguns minutos."}'::jsonb; END IF;
 SELECT * INTO c FROM detailnow_private.code_accounts WHERE login_code=v_code AND retired_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN
  PERFORM extensions.crypt(encode(extensions.digest(p_password,'sha256'),'hex'),extensions.gen_salt('bf',12));
  RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb;
 END IF;
 valid:=detailnow_private.code_password_matches(p_password,c.password_hash);
 IF NOT valid OR NOT detailnow_private.code_shadow_valid(c.user_id) THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=c.user_id AND m.active AND w.status='active') THEN RETURN '{"ok":false,"error":"Acesso suspenso. Procure a InfoTech.io."}'::jsonb; END IF;
 IF c.pending AND (c.temporary_expires_at IS NULL OR c.temporary_expires_at<=clock_timestamp()) THEN RETURN '{"ok":false,"error":"Senha temporária expirada. Solicite outra à InfoTech.io."}'::jsonb; END IF;
 RETURN detailnow_private.code_new_session(c.user_id,c.pending);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_login(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_login(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.detailnow_code_dispatch(p_token text,p_action text,p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.code_accounts%ROWTYPE; v_workspace uuid; v_role text; v_password text; v_hash bytea; v_result jsonb;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Sessão inválida' USING ERRCODE='42501'; END IF;
 v_hash:=extensions.digest(p_token,'sha256');
 SELECT a.* INTO c FROM detailnow_private.code_accounts a JOIN detailnow_private.code_sessions s ON s.user_id=a.user_id WHERE s.token_hash=v_hash AND s.expires_at>clock_timestamp() AND a.retired_at IS NULL FOR UPDATE OF a;
 IF NOT FOUND OR NOT detailnow_private.code_shadow_valid(c.user_id) THEN RAISE EXCEPTION 'Sessão expirada. Entre novamente.' USING ERRCODE='42501'; END IF;
 -- Recheck after locking account, so a concurrent password reset cannot revive an old session.
 IF NOT EXISTS(SELECT 1 FROM detailnow_private.code_sessions WHERE token_hash=v_hash AND user_id=c.user_id AND expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'Sessão expirada' USING ERRCODE='42501'; END IF;
 IF p_action='logout' THEN DELETE FROM detailnow_private.code_sessions WHERE token_hash=v_hash; RETURN '{"ok":true}'::jsonb; END IF;
 SELECT m.workspace_id,m.role INTO v_workspace,v_role FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=c.user_id AND m.active AND w.status='active' FOR SHARE OF w,m;
 IF NOT FOUND THEN RAISE EXCEPTION 'Acesso suspenso' USING ERRCODE='42501'; END IF;
 IF c.pending AND (c.temporary_expires_at IS NULL OR c.temporary_expires_at<=clock_timestamp()) THEN RAISE EXCEPTION 'Senha temporária expirada' USING ERRCODE='42501'; END IF;
 IF p_action='session' THEN RETURN jsonb_build_object('user_id',c.user_id,'login_code',c.login_code,'pending',c.pending); END IF;
 IF p_action='change_password' THEN
  IF NOT c.pending THEN RAISE EXCEPTION 'Solicite uma redefinição à InfoTech.io'; END IF;
  v_password:=p_args->>'password';
  IF v_password IS NULL OR length(v_password)<6 OR length(v_password)>100 OR detailnow_private.code_password_matches(v_password,c.password_hash) THEN RAISE EXCEPTION 'Escolha uma senha diferente, de 6 a 100 caracteres'; END IF;
  UPDATE detailnow_private.code_accounts SET password_hash='v2:'||extensions.crypt(encode(extensions.digest(v_password,'sha256'),'hex'),extensions.gen_salt('bf',12)),pending=false,temporary_expires_at=NULL WHERE user_id=c.user_id;
  DELETE FROM detailnow_private.code_sessions WHERE user_id=c.user_id;
  INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(c.user_id,'password_changed',v_workspace,'{}'::jsonb);
  RETURN detailnow_private.code_new_session(c.user_id,false);
 END IF;
 IF c.pending THEN RAISE EXCEPTION 'Altere a senha temporária antes de acessar os dados' USING ERRCODE='42501'; END IF;
 -- Only the service RPC sets these transaction-local claims; clients receive no Supabase JWT.
 PERFORM set_config('request.jwt.claim.sub',c.user_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c.user_id,'role','authenticated')::text,true);
 PERFORM set_config('detailnow.code_proxy_uid',c.user_id::text,true);
 IF p_action='workspaces' THEN
  RETURN jsonb_build_array((SELECT jsonb_build_object('id',w.id,'name',w.name,'created_at',w.created_at,'status',w.status) FROM public.detailnow_workspaces w WHERE w.id=v_workspace));
 ELSIF p_action='memberships' THEN RETURN jsonb_build_array(jsonb_build_object('workspace_id',v_workspace,'role',v_role));
 ELSIF p_action='is_admin' THEN RETURN 'false'::jsonb;
 ELSIF p_action IN ('load_state','save_state','team','restore_state') THEN
  IF p_args->>'p_workspace' IS DISTINCT FROM v_workspace::text THEN RAISE EXCEPTION 'Empresa não autorizada' USING ERRCODE='42501'; END IF;
  IF p_action='load_state' THEN RETURN public.detailnow_load_state(v_workspace);
  ELSIF p_action='save_state' THEN RETURN to_jsonb(public.detailnow_save_state(v_workspace,(p_args->>'p_revision')::integer,p_args->'p_data'));
  ELSIF p_action='team' THEN
   IF v_role<>'owner' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
   RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('display_name',m.display_name,'email',coalesce(a.login_code,u.email),'role',m.role,'active',m.active)) FROM public.detailnow_memberships m JOIN auth.users u ON u.id=m.user_id LEFT JOIN detailnow_private.code_accounts a ON a.user_id=m.user_id WHERE m.workspace_id=v_workspace),'[]'::jsonb);
  ELSIF p_action='restore_state' THEN RETURN to_jsonb(public.detailnow_restore_state(v_workspace,(p_args->>'p_revision')::integer,p_args->'p_data',p_args->>'p_confirm_name'));
  END IF;
 END IF;
 RAISE EXCEPTION 'Operação não permitida' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_dispatch(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_dispatch(text,text,jsonb) TO service_role;
