-- Company logo stays in the existing workspace-scoped state and backups.
-- Existing save/restore RPCs keep their permission and revision checks.
CREATE FUNCTION detailnow_private.guard_company_logo()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_logo text;
BEGIN
 -- Older clients and backups can omit the new property without erasing it.
 IF NOT (NEW.data ? 'companyLogo') THEN
  IF OLD.data ? 'companyLogo' THEN
   NEW.data:=NEW.data||jsonb_build_object('companyLogo',OLD.data->'companyLogo');
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.data->'companyLogo' IS NOT DISTINCT FROM OLD.data->'companyLogo' THEN RETURN NEW; END IF;
 IF detailnow_private.member_role(NEW.workspace_id) IS DISTINCT FROM 'owner' THEN
  RAISE EXCEPTION 'Somente o proprietário pode alterar a logo da empresa' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(NEW.data->'companyLogo') IS DISTINCT FROM 'string' THEN
  RAISE EXCEPTION 'Logo inválida';
 END IF;
 v_logo:=NEW.data->>'companyLogo';
 IF v_logo<>'' AND (length(v_logo)>120000 OR v_logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$') THEN
  RAISE EXCEPTION 'Formato ou tamanho de logo inválido';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION detailnow_private.guard_company_logo() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER detailnow_guard_company_logo BEFORE UPDATE OF data ON public.detailnow_state FOR EACH ROW EXECUTE FUNCTION detailnow_private.guard_company_logo();
