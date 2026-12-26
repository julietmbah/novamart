-- Phase 9.4.1: mandatory administrator MFA. Apply once to an existing NovaMart database.
-- Password-only staff sessions cannot issue or use an administrator grant.
-- No customer, catalogue, inventory, order or payment data is changed.
BEGIN;

CREATE FUNCTION novamart_admin.mfa_verified() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT coalesce(auth.jwt()->>'aal','')='aal2'
    AND coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"},{"method":"totp"}]'::jsonb;
$fn$;

-- A narrow, self-only pre-MFA check. No permissions, role or identity data is exposed.
CREATE FUNCTION public.admin_mfa_eligible() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT auth.uid() IS NOT NULL
    AND novamart_admin.session_key() IS NOT NULL
    AND coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"}]'::jsonb
    AND novamart_admin.staff_permission('dashboard.read');
$fn$;

CREATE OR REPLACE FUNCTION public.admin_has_permission(p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT novamart_admin.mfa_verified()
    AND novamart_admin.session_active()
    AND novamart_admin.staff_permission(p_permission);
$fn$;

-- Retain Phase 9.1 membership locking, grant tombstones and twelve-hour expiry.
CREATE OR REPLACE FUNCTION public.admin_record_signin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k uuid:=novamart_admin.session_key();
BEGIN
  IF k IS NULL OR auth.uid() IS NULL OR NOT novamart_admin.mfa_verified() THEN RETURN false; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=auth.uid() FOR SHARE;
  IF NOT FOUND OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN false; END IF;
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id) VALUES(k,auth.uid()) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'admin_signin');
    RETURN true;
  END IF;
  RETURN novamart_admin.session_active();
END;$fn$;

REVOKE ALL ON FUNCTION novamart_admin.mfa_verified() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_mfa_eligible(),public.admin_has_permission(text),public.admin_record_signin()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_mfa_eligible(),public.admin_has_permission(text),public.admin_record_signin() TO authenticated;

-- Require a fresh sign-in for grants issued before mandatory MFA was introduced.
UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL;
COMMIT;
