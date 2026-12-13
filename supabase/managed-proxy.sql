-- InfoTech: app-specific password and session authentication.
-- Shadow Auth identities are randomly generated, banned, and never issue client tokens.
-- Only the service-role Edge Function can dispatch a fixed list of operations.
BEGIN;
CREATE TABLE detailnow_private.code_accounts (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 login_code text NOT NULL UNIQUE CHECK(login_code ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
 password_hash text NOT NULL,
 pending boolean NOT NULL DEFAULT true,
 temporary_expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE detailnow_private.code_sessions (
 token_hash bytea PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES detailnow_private.code_accounts(user_id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX ON detailnow_private.code_sessions(user_id);
CREATE TABLE detailnow_private.code_attempts (
 bucket text PRIMARY KEY,
 window_at timestamptz NOT NULL,
 attempts integer NOT NULL
);
ALTER TABLE detailnow_private.code_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE detailnow_private.code_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE detailnow_private.code_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON detailnow_private.code_accounts,detailnow_private.code_sessions,detailnow_private.code_attempts FROM PUBLIC,anon,authenticated;

CREATE FUNCTION detailnow_private.code_direct_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM detailnow_private.code_accounts WHERE user_id=auth.uid())
 OR coalesce(current_setting('detailnow.code_proxy_uid',true),'')=auth.uid()::text;
$$;
REVOKE ALL ON FUNCTION detailnow_private.code_direct_allowed() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION detailnow_private.code_direct_allowed() TO authenticated;

CREATE OR REPLACE FUNCTION detailnow_private.member_role(p_workspace uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.role FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id
 JOIN auth.users u ON u.id=m.user_id
 WHERE m.workspace_id=p_workspace AND m.user_id=auth.uid() AND m.active AND w.status='active' AND u.email_confirmed_at IS NOT NULL
 AND (EXISTS(SELECT 1 FROM public.detailnow_platform_admins a WHERE a.user_id=m.user_id)
 OR (SELECT count(*) FROM public.detailnow_memberships x WHERE x.user_id=m.user_id)=1)
 AND detailnow_private.code_direct_allowed();
$$;
CREATE POLICY detailnow_code_membership_gate ON public.detailnow_memberships AS RESTRICTIVE FOR SELECT TO authenticated USING(detailnow_private.code_direct_allowed());
CREATE POLICY detailnow_code_workspace_gate ON public.detailnow_workspaces AS RESTRICTIVE FOR SELECT TO authenticated USING(detailnow_private.code_direct_allowed());

CREATE FUNCTION detailnow_private.code_assert_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.detailnow_is_platform_admin() THEN RAISE EXCEPTION 'Acesso administrativo negado' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION detailnow_private.code_assert_admin() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION detailnow_private.code_shadow_valid(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user
 AND u.email ~ '^shadow-[0-9a-f]{32}@detailnow\.invalid$'
 AND u.raw_app_meta_data->>'detailnow_shadow'='true'
 AND u.email_confirmed_at IS NOT NULL AND u.banned_until>now()+interval '1 year'
 AND NOT EXISTS(SELECT 1 FROM public.detailnow_platform_admins a WHERE a.user_id=u.id));
$$;
REVOKE ALL ON FUNCTION detailnow_private.code_shadow_valid(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.detailnow_code_admin_register(p_user uuid,p_code text,p_name text,p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_workspace uuid; v_email text; v_temp text:=encode(extensions.gen_random_bytes(18),'hex');
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 IF p_code IS NULL OR p_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 2 AND 90 THEN RAISE EXCEPTION 'Nome ou usuário inválido'; END IF;
 IF NOT detailnow_private.code_shadow_valid(p_user) THEN RAISE EXCEPTION 'Identidade técnica inválida'; END IF;
 SELECT email INTO v_email FROM auth.users WHERE id=p_user;
 IF p_workspace IS NULL THEN
  v_workspace:=public.detailnow_admin_provision_company(trim(p_name),v_email);
 ELSE
  PERFORM public.detailnow_admin_provision_staff(p_workspace,v_email);
  v_workspace:=p_workspace;
 END IF;
 UPDATE public.detailnow_memberships SET display_name=trim(p_name) WHERE workspace_id=v_workspace AND user_id=p_user;
 INSERT INTO detailnow_private.code_accounts(user_id,login_code,password_hash,temporary_expires_at)
 VALUES(p_user,p_code,extensions.crypt(v_temp,extensions.gen_salt('bf',12)),clock_timestamp()+interval '72 hours');
 RETURN jsonb_build_object('workspace_id',v_workspace,'login_code',p_code,'temporary_password',v_temp,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_register(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_register(uuid,text,text,uuid) TO authenticated;

CREATE FUNCTION public.detailnow_code_admin_reset(p_user uuid,p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_temp text:=encode(extensions.gen_random_bytes(18),'hex'); v_code text;
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id
 WHERE m.user_id=p_user AND m.workspace_id=p_workspace AND w.status<>'deleted') OR NOT detailnow_private.code_shadow_valid(p_user) THEN
  RAISE EXCEPTION 'Conta antiga ou não gerenciada por este sistema';
 END IF;
 UPDATE detailnow_private.code_accounts SET password_hash=extensions.crypt(v_temp,extensions.gen_salt('bf',12)),pending=true,temporary_expires_at=clock_timestamp()+interval '72 hours'
 WHERE user_id=p_user RETURNING login_code INTO v_code;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta antiga: migre o acesso primeiro'; END IF;
 DELETE FROM detailnow_private.code_sessions WHERE user_id=p_user;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'password_reset_completed',p_workspace,jsonb_build_object('user_id',p_user));
 RETURN jsonb_build_object('login_code',v_code,'temporary_password',v_temp,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) TO authenticated;

CREATE FUNCTION public.detailnow_code_admin_migrate(p_old uuid,p_new uuid,p_workspace uuid,p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m public.detailnow_memberships%ROWTYPE; v_temp text:=encode(extensions.gen_random_bytes(18),'hex');
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 IF p_code IS NULL OR p_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR NOT detailnow_private.code_shadow_valid(p_new) THEN RAISE EXCEPTION 'Dados inválidos'; END IF;
 PERFORM 1 FROM public.detailnow_workspaces WHERE id=p_workspace AND status<>'deleted' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Estabelecimento inexistente'; END IF;
 SELECT * INTO m FROM public.detailnow_memberships WHERE user_id=p_old AND workspace_id=p_workspace FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM detailnow_private.code_accounts WHERE user_id=p_old) OR EXISTS(SELECT 1 FROM public.detailnow_platform_admins WHERE user_id=p_old) OR p_old=auth.uid() THEN RAISE EXCEPTION 'Conta não elegível para migração'; END IF;
 IF EXISTS(SELECT 1 FROM public.detailnow_memberships WHERE user_id=p_new) THEN RAISE EXCEPTION 'Identidade técnica já vinculada'; END IF;
 INSERT INTO public.detailnow_memberships(workspace_id,user_id,role,active,display_name) VALUES(p_workspace,p_new,m.role,m.active,m.display_name);
 IF m.role='owner' THEN
  UPDATE public.detailnow_workspaces SET owner_id=p_new WHERE id=p_workspace AND owner_id=p_old;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proprietário inconsistente'; END IF;
 END IF;
 INSERT INTO detailnow_private.code_accounts(user_id,login_code,password_hash,temporary_expires_at) VALUES(p_new,p_code,extensions.crypt(v_temp,extensions.gen_salt('bf',12)),clock_timestamp()+interval '72 hours');
 DELETE FROM public.detailnow_memberships WHERE workspace_id=p_workspace AND user_id=p_old;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'account_migrated_to_code',p_workspace,jsonb_build_object('previous_user_id',p_old,'user_id',p_new));
 RETURN jsonb_build_object('login_code',p_code,'temporary_password',v_temp,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_migrate(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_migrate(uuid,uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.detailnow_code_admin_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',m.user_id,'workspace_id',m.workspace_id,'role',m.role,'login_code',c.login_code,'managed',c.user_id IS NOT NULL,'pending',c.pending,'expired',c.pending AND c.temporary_expires_at<=now(),'display_name',m.display_name))
 FROM public.detailnow_memberships m LEFT JOIN detailnow_private.code_accounts c ON c.user_id=m.user_id),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_list() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_list() TO authenticated;

CREATE FUNCTION detailnow_private.code_throttle(p_bucket text,p_max integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 INSERT INTO detailnow_private.code_attempts(bucket,window_at,attempts) VALUES(p_bucket,clock_timestamp(),1)
 ON CONFLICT(bucket) DO UPDATE SET window_at=CASE WHEN detailnow_private.code_attempts.window_at<clock_timestamp()-interval '5 minutes' THEN clock_timestamp() ELSE detailnow_private.code_attempts.window_at END,
 attempts=CASE WHEN detailnow_private.code_attempts.window_at<clock_timestamp()-interval '5 minutes' THEN 1 ELSE least(detailnow_private.code_attempts.attempts+1,100000) END
 RETURNING attempts INTO n;
 RETURN n<=p_max;
END $$;
REVOKE ALL ON FUNCTION detailnow_private.code_throttle(text,integer) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION detailnow_private.code_new_session(p_user uuid,p_pending boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_token text:=encode(extensions.gen_random_bytes(32),'hex'); v_code text; v_exp timestamptz;
BEGIN
 SELECT login_code INTO STRICT v_code FROM detailnow_private.code_accounts WHERE user_id=p_user;
 v_exp:=clock_timestamp()+CASE WHEN p_pending THEN interval '15 minutes' ELSE interval '12 hours' END;
 DELETE FROM detailnow_private.code_sessions WHERE user_id=p_user AND expires_at<=clock_timestamp();
 -- Limit each account to 10 active sessions.
 DELETE FROM detailnow_private.code_sessions WHERE token_hash IN (SELECT token_hash FROM detailnow_private.code_sessions WHERE user_id=p_user ORDER BY expires_at DESC OFFSET 9);
 INSERT INTO detailnow_private.code_sessions(token_hash,user_id,expires_at) VALUES(extensions.digest(v_token,'sha256'),p_user,v_exp);
 RETURN jsonb_build_object('ok',true,'token',v_token,'user_id',p_user,'login_code',v_code,'pending',p_pending,'expires_at',v_exp);
END $$;
REVOKE ALL ON FUNCTION detailnow_private.code_new_session(uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.detailnow_code_login(p_code text,p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.code_accounts%ROWTYPE; v_code text:=lower(trim(coalesce(p_code,''))); valid boolean; v_bucket text;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF v_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR p_password IS NULL OR octet_length(p_password)>72 OR octet_length(p_password)<1 THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 v_bucket:=substr(encode(extensions.digest(v_code,'sha256'),'hex'),1,4);
 IF NOT detailnow_private.code_throttle('global',240) OR NOT detailnow_private.code_throttle('login:'||v_bucket,8) THEN RETURN '{"ok":false,"error":"Muitas tentativas. Tente novamente em alguns minutos."}'::jsonb; END IF;
 SELECT * INTO c FROM detailnow_private.code_accounts WHERE login_code=v_code FOR UPDATE;
 IF NOT FOUND THEN
  PERFORM extensions.crypt(p_password,extensions.gen_salt('bf',12));
  RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb;
 END IF;
 valid:=extensions.crypt(p_password,c.password_hash)=c.password_hash;
 IF NOT valid OR NOT detailnow_private.code_shadow_valid(c.user_id) THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=c.user_id AND m.active AND w.status='active') THEN RETURN '{"ok":false,"error":"Acesso suspenso. Procure a InfoTech.io."}'::jsonb; END IF;
 IF c.pending AND (c.temporary_expires_at IS NULL OR c.temporary_expires_at<=clock_timestamp()) THEN RETURN '{"ok":false,"error":"Senha temporária expirada. Solicite outra à InfoTech.io."}'::jsonb; END IF;
 RETURN detailnow_private.code_new_session(c.user_id,c.pending);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_login(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_login(text,text) TO service_role;

CREATE FUNCTION public.detailnow_code_dispatch(p_token text,p_action text,p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.code_accounts%ROWTYPE; v_workspace uuid; v_role text; v_password text; v_hash bytea; v_result jsonb;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Sessão inválida' USING ERRCODE='42501'; END IF;
 v_hash:=extensions.digest(p_token,'sha256');
 SELECT a.* INTO c FROM detailnow_private.code_accounts a JOIN detailnow_private.code_sessions s ON s.user_id=a.user_id WHERE s.token_hash=v_hash AND s.expires_at>clock_timestamp() FOR UPDATE OF a;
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
  IF v_password IS NULL OR length(v_password)<12 OR octet_length(v_password)>72 OR extensions.crypt(v_password,c.password_hash)=c.password_hash THEN RAISE EXCEPTION 'Use uma senha diferente com pelo menos 12 caracteres e até 72 bytes'; END IF;
  UPDATE detailnow_private.code_accounts SET password_hash=extensions.crypt(v_password,extensions.gen_salt('bf',12)),pending=false,temporary_expires_at=NULL WHERE user_id=c.user_id;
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
COMMIT;
