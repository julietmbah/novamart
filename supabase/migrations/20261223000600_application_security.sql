-- Phase 9.1: application security. Apply once on the development database.
-- No changes to customer accounts, payments, orders, catalogue, or stock.
BEGIN;
-- Staff access is limited to 12 hours from the first audited sign-in, not
-- extended by JWT refresh or repeat calls to admin_record_signin.
CREATE OR REPLACE FUNCTION novamart_admin.session_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT EXISTS (SELECT 1 FROM novamart_admin.staff_sessions
    WHERE session_id=novamart_admin.session_key() AND actor_id=auth.uid()
      AND revoked_at IS NULL
      AND signed_in_at > statement_timestamp()-interval '12 hours'
      AND signed_in_at <= statement_timestamp());
$fn$;
-- Recheck membership under a row lock when issuing a grant. Membership changes
-- and session registration serialize, so a concurrent deactivation cannot
-- leave an unrevoked grant that becomes usable on later reactivation.
CREATE OR REPLACE FUNCTION public.admin_record_signin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k uuid:=novamart_admin.session_key();
BEGIN
  IF k IS NULL OR auth.uid() IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=auth.uid() FOR SHARE;
  IF NOT FOUND OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN false; END IF;
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id) VALUES(k,auth.uid()) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'admin_signin');
    RETURN true;
  END IF;
  RETURN novamart_admin.session_active();
END;$fn$;
-- Existing session tombstones are retained. Reactivating or changing a staff
-- member's role requires a fresh audited sign-in. Do not delete memberships
-- to deactivate staff; account classification deliberately retains them.
CREATE FUNCTION novamart_admin.revoke_changed_staff_sessions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF TG_OP='DELETE' THEN
    UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp()
      WHERE actor_id=OLD.user_id AND revoked_at IS NULL;
    RETURN OLD;
  END IF;
  IF NEW.active IS DISTINCT FROM OLD.active OR NEW.role IS DISTINCT FROM OLD.role OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp()
      WHERE actor_id IN (OLD.user_id,NEW.user_id) AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;$fn$;
CREATE TRIGGER revoke_changed_staff_sessions
AFTER UPDATE OF active,role,user_id OR DELETE ON novamart_admin.members
FOR EACH ROW EXECUTE FUNCTION novamart_admin.revoke_changed_staff_sessions();
REVOKE ALL ON FUNCTION novamart_admin.session_active(),novamart_admin.revoke_changed_staff_sessions() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_record_signin() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_record_signin() TO authenticated;
COMMIT;
