-- Managed credentials, scoped to DetailNow. Apply only after reviewing role grants.
-- No changes to shared Auth settings or existing accounts.
-- STOP: the current shared project contains a trigger that trusts editable user_metadata.
-- This draft must not be applied to that project. Validate in an isolated staging project first.
DO $ BEGIN
 IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal AND tgname='emp_on_auth_user_created') THEN
  RAISE EXCEPTION 'Shared Auth trigger requires independent isolation review; do not deploy managed identities here';
 END IF;
END $;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='detailnow_client') THEN
  RAISE EXCEPTION 'Role already exists; review its grants before applying';
 END IF;
 CREATE ROLE detailnow_client NOLOGIN NOINHERIT;
END $$;
GRANT detailnow_client TO authenticator;
GRANT USAGE ON SCHEMA public, auth, detailnow_private TO detailnow_client;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.jwt() TO detailnow_client;

CREATE TABLE detailnow_private.managed_credentials (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 login_code text NOT NULL UNIQUE CHECK(login_code ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
 pending boolean NOT NULL DEFAULT true,
 expires_at timestamptz,
 not_before timestamptz NOT NULL DEFAULT clock_timestamp(),
 operation_id uuid,
 operation text CHECK(operation IN ('reset','change')),
 operation_started timestamptz,
 operation_actor uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((operation_id IS NULL AND operation IS NULL AND operation_started IS NULL AND operation_actor IS NULL)
 OR (operation_id IS NOT NULL AND operation IS NOT NULL AND operation_started IS NOT NULL AND operation_actor IS NOT NULL))
);
ALTER TABLE detailnow_private.managed_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON detailnow_private.managed_credentials FROM PUBLIC, anon, authenticated, detailnow_client;

CREATE FUNCTION detailnow_private.managed_status()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.managed_credentials%ROWTYPE; v_role text; v_email text; v_session text; v_uid uuid:=auth.uid();
BEGIN
 IF v_uid IS NULL THEN RETURN 'blocked'; END IF;
 SELECT role,email INTO v_role,v_email FROM auth.users WHERE id=v_uid;
 IF NOT FOUND THEN RETURN 'blocked'; END IF;
 SELECT * INTO c FROM detailnow_private.managed_credentials WHERE user_id=v_uid;
 IF NOT FOUND THEN RETURN CASE WHEN v_role='detailnow_client' OR auth.jwt()->>'role'='detailnow_client' THEN 'blocked' ELSE 'legacy' END; END IF;
 IF v_role<>'detailnow_client' OR auth.jwt()->>'role' IS DISTINCT FROM 'detailnow_client' OR v_email IS DISTINCT FROM c.login_code||'@detailnow.invalid'
 OR c.operation_id IS NOT NULL THEN RETURN 'blocked'; END IF;
 v_session:=auth.jwt()->>'session_id';
 IF v_session IS NULL OR v_session !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN 'blocked'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=v_session::uuid AND s.user_id=v_uid AND s.created_at>=c.not_before) THEN RETURN 'blocked'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=v_uid AND m.active AND w.status='active') THEN RETURN 'blocked'; END IF;
 IF c.pending THEN RETURN CASE WHEN c.expires_at>now() THEN 'pending' ELSE 'expired' END; END IF;
 RETURN 'ready';
END $$;
REVOKE ALL ON FUNCTION detailnow_private.managed_status() FROM PUBLIC,anon,authenticated,detailnow_client;

CREATE FUNCTION detailnow_private.managed_access_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT detailnow_private.managed_status() IN ('legacy','ready');
$$;
REVOKE ALL ON FUNCTION detailnow_private.managed_access_allowed() FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION detailnow_private.managed_access_allowed() TO detailnow_client;

CREATE OR REPLACE FUNCTION detailnow_private.member_role(p_workspace uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.role FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id
 JOIN auth.users u ON u.id=m.user_id
 WHERE m.workspace_id=p_workspace AND m.user_id=auth.uid() AND m.active AND w.status='active' AND u.email_confirmed_at IS NOT NULL
 AND (EXISTS(SELECT 1 FROM public.detailnow_platform_admins a WHERE a.user_id=m.user_id)
 OR (SELECT count(*) FROM public.detailnow_memberships x WHERE x.user_id=m.user_id)=1)
 AND detailnow_private.managed_access_allowed();
$$;

-- The existing SELECT policies are TO authenticated, not to the isolated role.
CREATE POLICY detailnow_managed_member_read ON public.detailnow_memberships FOR SELECT TO detailnow_client USING (user_id=(SELECT auth.uid()) AND active);
CREATE POLICY detailnow_managed_workspace_read ON public.detailnow_workspaces FOR SELECT TO detailnow_client USING (detailnow_private.member_role(id) IS NOT NULL);
CREATE POLICY detailnow_managed_state_read ON public.detailnow_state FOR SELECT TO detailnow_client USING (detailnow_private.member_role(workspace_id)='owner');
CREATE POLICY detailnow_managed_backup_read ON public.detailnow_daily_backups FOR SELECT TO detailnow_client USING (detailnow_private.member_role(workspace_id)='owner');
CREATE POLICY detailnow_managed_restore_read ON public.detailnow_restore_points FOR SELECT TO detailnow_client USING (detailnow_private.member_role(workspace_id)='owner');
CREATE POLICY detailnow_managed_member_gate ON public.detailnow_memberships AS RESTRICTIVE FOR SELECT TO detailnow_client USING (detailnow_private.managed_access_allowed());
CREATE POLICY detailnow_managed_workspace_gate ON public.detailnow_workspaces AS RESTRICTIVE FOR SELECT TO detailnow_client USING (detailnow_private.managed_access_allowed());
GRANT SELECT ON public.detailnow_memberships,public.detailnow_workspaces,public.detailnow_state,public.detailnow_daily_backups,public.detailnow_restore_points TO detailnow_client;
GRANT EXECUTE ON FUNCTION detailnow_private.member_role(uuid) TO detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_is_platform_admin(),public.detailnow_current_user_confirmed(),public.detailnow_load_state(uuid),public.detailnow_save_state(uuid,integer,jsonb),public.detailnow_team(uuid),public.detailnow_restore_state(uuid,integer,jsonb,text) TO detailnow_client;

CREATE FUNCTION public.detailnow_managed_status()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT detailnow_private.managed_status();
$$;
REVOKE ALL ON FUNCTION public.detailnow_managed_status() FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_managed_status() TO authenticated,detailnow_client;

CREATE FUNCTION public.detailnow_managed_register(p_user uuid,p_code text,p_name text,p_workspace uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_workspace uuid; v_email text:=p_code||'@detailnow.invalid';
BEGIN
 IF NOT public.detailnow_is_platform_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR length(trim(p_name)) NOT BETWEEN 2 AND 90 THEN RAISE EXCEPTION 'Dados inválidos'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user AND role='detailnow_client' AND email=v_email AND email_confirmed_at IS NOT NULL AND raw_app_meta_data->>'detailnow_managed'='true') THEN RAISE EXCEPTION 'Identidade não isolada'; END IF;
 IF p_workspace IS NULL THEN
  v_workspace:=public.detailnow_admin_provision_company(p_name,v_email);
 ELSE
  PERFORM public.detailnow_admin_provision_staff(p_workspace,v_email);
  v_workspace:=p_workspace;
  UPDATE public.detailnow_memberships SET display_name=trim(p_name) WHERE workspace_id=v_workspace AND user_id=p_user;
 END IF;
 INSERT INTO detailnow_private.managed_credentials(user_id,login_code,expires_at,not_before) VALUES(p_user,p_code,clock_timestamp()+interval '72 hours',clock_timestamp());
 RETURN v_workspace;
END $$;
REVOKE ALL ON FUNCTION public.detailnow_managed_register(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_managed_register(uuid,text,text,uuid) TO authenticated;

CREATE FUNCTION public.detailnow_managed_claim_reset(p_user uuid,p_workspace uuid,p_operation uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_code text;
BEGIN
 IF NOT public.detailnow_is_platform_admin() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id JOIN auth.users u ON u.id=m.user_id WHERE m.user_id=p_user AND m.workspace_id=p_workspace AND w.status<>'deleted' AND u.role='detailnow_client' AND NOT EXISTS(SELECT 1 FROM public.detailnow_platform_admins a WHERE a.user_id=m.user_id)) THEN RAISE EXCEPTION 'Conta não gerenciada por este sistema'; END IF;
 UPDATE detailnow_private.managed_credentials SET pending=true, not_before=clock_timestamp(),expires_at=NULL,operation_id=p_operation,operation='reset',operation_started=clock_timestamp(),operation_actor=auth.uid()
 WHERE user_id=p_user AND (operation_id IS NULL OR operation_started<clock_timestamp()-interval '10 minutes') RETURNING login_code INTO v_code;
 IF v_code IS NULL THEN RAISE EXCEPTION 'Operação em andamento ou conta não gerenciada'; END IF;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'password_reset_requested',p_workspace,jsonb_build_object('user_id',p_user));
 RETURN v_code;
END $$;
REVOKE ALL ON FUNCTION public.detailnow_managed_claim_reset(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_managed_claim_reset(uuid,uuid,uuid) TO authenticated;

CREATE FUNCTION public.detailnow_managed_claim_change(p_operation uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_code text;
BEGIN
 IF p_operation IS NULL OR detailnow_private.managed_status()<>'pending' THEN RAISE EXCEPTION 'Sessão inválida ou senha temporária expirada' USING ERRCODE='42501'; END IF;
 UPDATE detailnow_private.managed_credentials SET operation_id=p_operation,operation='change',operation_started=clock_timestamp(),operation_actor=auth.uid()
 WHERE user_id=auth.uid() AND pending AND operation_id IS NULL AND expires_at>clock_timestamp() RETURNING login_code INTO v_code;
 IF v_code IS NULL THEN RAISE EXCEPTION 'Operação em andamento'; END IF;
 RETURN v_code;
END $$;
REVOKE ALL ON FUNCTION public.detailnow_managed_claim_change(uuid) FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_managed_claim_change(uuid) TO detailnow_client;

CREATE FUNCTION public.detailnow_managed_finish(p_user uuid,p_operation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.managed_credentials%ROWTYPE; v_workspace uuid;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM detailnow_private.managed_credentials WHERE user_id=p_user AND operation_id=p_operation FOR UPDATE;
 IF NOT FOUND OR c.operation IS NULL THEN RAISE EXCEPTION 'Operação inválida'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.role='detailnow_client' AND u.email=c.login_code||'@detailnow.invalid' AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Identidade inválida'; END IF;
 UPDATE detailnow_private.managed_credentials SET pending=(c.operation='reset'),expires_at=CASE WHEN c.operation='reset' THEN clock_timestamp()+interval '72 hours' ELSE NULL END,not_before=clock_timestamp(),operation_id=NULL,operation=NULL,operation_started=NULL,operation_actor=NULL WHERE user_id=p_user;
 SELECT workspace_id INTO v_workspace FROM public.detailnow_memberships WHERE user_id=p_user LIMIT 1;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(c.operation_actor,CASE WHEN c.operation='reset' THEN 'password_reset_completed' ELSE 'password_changed' END,v_workspace,jsonb_build_object('user_id',p_user));
END $$;
REVOKE ALL ON FUNCTION public.detailnow_managed_finish(uuid,uuid) FROM PUBLIC,anon,authenticated,detailnow_client;
GRANT EXECUTE ON FUNCTION public.detailnow_managed_finish(uuid,uuid) TO service_role;

-- Fail closed if the role can access any unrelated public or storage table or
-- execute any unrelated public function. Do not weaken other applications' grants.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','storage') AND c.relkind IN ('r','p','v','m','f')
 AND (n.nspname<>'public' OR c.relname NOT LIKE 'detailnow_%')
 AND (has_table_privilege('detailnow_client',c.oid,'SELECT') OR has_table_privilege('detailnow_client',c.oid,'INSERT') OR has_table_privilege('detailnow_client',c.oid,'UPDATE') OR has_table_privilege('detailnow_client',c.oid,'DELETE'))) THEN
  RAISE EXCEPTION 'Role has unrelated table privileges';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname NOT LIKE 'detailnow_%' AND has_function_privilege('detailnow_client',p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'Role has unrelated function privileges'; END IF;
 IF pg_has_role('detailnow_client','authenticated','MEMBER') OR pg_has_role('detailnow_client','anon','MEMBER') THEN RAISE EXCEPTION 'Unexpected inherited role'; END IF;
END $$;
