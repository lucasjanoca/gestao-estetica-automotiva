-- The sole first-access credential is a private, high-entropy account ID.
-- New accounts have no application password until the customer creates one.
ALTER TABLE detailnow_private.code_accounts ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE detailnow_private.code_accounts ADD CONSTRAINT detailnow_passwordless_pending CHECK (password_hash IS NOT NULL OR (pending AND login_code ~ '-[0-9a-f]{24}$'));
CREATE FUNCTION detailnow_private.code_new_private_id(p_prefix text)
RETURNS text LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT left(p_prefix,23)||'-'||encode(extensions.gen_random_bytes(12),'hex');
$$;
REVOKE ALL ON FUNCTION detailnow_private.code_new_private_id(text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.detailnow_code_admin_register(p_user uuid,p_code text,p_name text,p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_workspace uuid; v_email text; v_code text;
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 IF p_code IS NULL OR p_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 2 AND 90 THEN RAISE EXCEPTION 'Nome ou usuário inválido'; END IF;
 IF NOT detailnow_private.code_shadow_valid(p_user) THEN RAISE EXCEPTION 'Identidade técnica inválida'; END IF;
 v_code:=detailnow_private.code_new_private_id(p_code);
 SELECT email INTO v_email FROM auth.users WHERE id=p_user;
 IF p_workspace IS NULL THEN
  v_workspace:=public.detailnow_admin_provision_company(trim(p_name),v_email);
 ELSE
  PERFORM public.detailnow_admin_provision_staff(p_workspace,v_email);
  v_workspace:=p_workspace;
 END IF;
 UPDATE public.detailnow_memberships SET display_name=trim(p_name) WHERE workspace_id=v_workspace AND user_id=p_user;
 INSERT INTO detailnow_private.code_accounts(user_id,login_code,password_hash,temporary_expires_at)
 VALUES(p_user,v_code,NULL,clock_timestamp()+interval '72 hours');
 RETURN jsonb_build_object('workspace_id',v_workspace,'login_code',v_code,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_register(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_register(uuid,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.detailnow_code_admin_reset(p_user uuid,p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_code text;
BEGIN
 PERFORM detailnow_private.code_assert_admin();
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id
 WHERE m.user_id=p_user AND m.workspace_id=p_workspace AND w.status<>'deleted') OR NOT detailnow_private.code_shadow_valid(p_user) THEN
  RAISE EXCEPTION 'Conta antiga ou não gerenciada por este sistema';
 END IF;
 UPDATE detailnow_private.code_accounts SET login_code=detailnow_private.code_new_private_id(regexp_replace(login_code,'-[0-9a-f]{24}
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta antiga: migre o acesso primeiro'; END IF;
 DELETE FROM detailnow_private.code_sessions WHERE user_id=p_user;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'password_reset_completed',p_workspace,jsonb_build_object('user_id',p_user));
 RETURN jsonb_build_object('login_code',v_code,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.detailnow_code_admin_migrate(p_old uuid,p_new uuid,p_workspace uuid,p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m public.detailnow_memberships%ROWTYPE; v_code text;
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
 INSERT INTO detailnow_private.code_accounts(user_id,login_code,password_hash,temporary_expires_at) VALUES(p_new,detailnow_private.code_new_private_id(p_code),NULL,clock_timestamp()+interval '72 hours') RETURNING login_code INTO v_code;
 DELETE FROM public.detailnow_memberships WHERE workspace_id=p_workspace AND user_id=p_old;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'account_migrated_to_code',p_workspace,jsonb_build_object('previous_user_id',p_old,'user_id',p_new));
 RETURN jsonb_build_object('login_code',v_code,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_migrate(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_migrate(uuid,uuid,uuid,text) TO authenticated;

,'')),password_hash=NULL,pending=true,temporary_expires_at=clock_timestamp()+interval '72 hours'
 WHERE user_id=p_user AND retired_at IS NULL RETURNING login_code INTO v_code;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta antiga: migre o acesso primeiro'; END IF;
 DELETE FROM detailnow_private.code_sessions WHERE user_id=p_user;
 INSERT INTO public.detailnow_platform_audit(actor_id,action,workspace_id,details) VALUES(auth.uid(),'password_reset_completed',p_workspace,jsonb_build_object('user_id',p_user));
 RETURN jsonb_build_object('login_code',v_code,'temporary_password',v_temp,'expires_hours',72);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_admin_reset(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.detailnow_code_admin_migrate(p_old uuid,p_new uuid,p_workspace uuid,p_code text)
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

CREATE OR REPLACE FUNCTION public.detailnow_code_login(p_code text,p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c detailnow_private.code_accounts%ROWTYPE; v_code text:=lower(trim(coalesce(p_code,''))); valid boolean; v_bucket text;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF v_code !~ '^[a-z0-9][a-z0-9-]{2,47}$' OR p_password IS NULL OR length(p_password)>100 THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 v_bucket:=substr(encode(extensions.digest(v_code,'sha256'),'hex'),1,4);
 IF NOT detailnow_private.code_throttle('global',240) OR NOT detailnow_private.code_throttle('login:'||v_bucket,8) THEN RETURN '{"ok":false,"error":"Muitas tentativas. Tente novamente em alguns minutos."}'::jsonb; END IF;
 SELECT * INTO c FROM detailnow_private.code_accounts WHERE login_code=v_code AND retired_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN
  PERFORM extensions.crypt(encode(extensions.digest(p_password,'sha256'),'hex'),extensions.gen_salt('bf',12));
  RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb;
 END IF;
 valid:=CASE WHEN c.password_hash IS NULL THEN c.pending AND v_code ~ '-[0-9a-f]{24}
 IF NOT valid OR NOT detailnow_private.code_shadow_valid(c.user_id) THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=c.user_id AND m.active AND w.status='active') THEN RETURN '{"ok":false,"error":"Acesso suspenso. Procure a InfoTech.io."}'::jsonb; END IF;
 IF c.pending AND (c.temporary_expires_at IS NULL OR c.temporary_expires_at<=clock_timestamp()) THEN RETURN '{"ok":false,"error":"Senha temporária expirada. Solicite outra à InfoTech.io."}'::jsonb; END IF;
 RETURN detailnow_private.code_new_session(c.user_id,c.pending);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_login(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_login(text,text) TO service_role;

 AND p_password='' ELSE detailnow_private.code_password_matches(p_password,c.password_hash) END;
 IF NOT valid OR NOT detailnow_private.code_shadow_valid(c.user_id) THEN RETURN '{"ok":false,"error":"Usuário ou senha inválidos."}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.detailnow_memberships m JOIN public.detailnow_workspaces w ON w.id=m.workspace_id WHERE m.user_id=c.user_id AND m.active AND w.status='active') THEN RETURN '{"ok":false,"error":"Acesso suspenso. Procure a InfoTech.io."}'::jsonb; END IF;
 IF c.pending AND (c.temporary_expires_at IS NULL OR c.temporary_expires_at<=clock_timestamp()) THEN RETURN '{"ok":false,"error":"Senha temporária expirada. Solicite outra à InfoTech.io."}'::jsonb; END IF;
 RETURN detailnow_private.code_new_session(c.user_id,c.pending);
END $$;
REVOKE ALL ON FUNCTION public.detailnow_code_login(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.detailnow_code_login(text,text) TO service_role;

