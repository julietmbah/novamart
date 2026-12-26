-- Trusted SQL Editor only. Simulates signed provider claims; NOT real OTP verification.
-- Run after the MFA migration on the isolated database. All writes roll back.
BEGIN;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='5s';
DO $test$
DECLARE
  staff uuid;
  customer uuid;
  k uuid:=gen_random_uuid();
  k2 uuid:=gen_random_uuid();
  base jsonb;
  strong jsonb;
  rejected boolean;
  audits_before bigint;
BEGIN
  SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
  WHERE m.role='super_admin' AND m.active AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  IF staff IS NULL THEN RAISE EXCEPTION 'This test requires an active confirmed super administrator.'; END IF;
  IF has_function_privilege('anon','public.admin_mfa_eligible()','EXECUTE')
    OR has_function_privilege('service_role','public.admin_mfa_eligible()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_mfa_eligible()','EXECUTE')
    OR has_function_privilege('authenticated','novamart_admin.mfa_verified()','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: MFA function grants'; END IF;
  base:=jsonb_build_object('sub',staff,'role','authenticated','session_id',k,'amr','[{"method":"password"}]'::jsonb);
  strong:=base||'{"aal":"aal2","amr":[{"method":"password"},{"method":"totp"}]}'::jsonb;
  SELECT count(*) INTO audits_before FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',(base||'{"aal":"aal1"}'::jsonb)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_mfa_eligible() OR public.admin_record_signin() OR public.admin_has_permission('dashboard.read')
    OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: AAL1 login gate'; END IF;
  rejected:=false;
  BEGIN PERFORM public.admin_dashboard_analytics(7);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: direct analytics RPC accepted AAL1'; END IF;
  rejected:=false;
  BEGIN PERFORM public.admin_list_products('','all',NULL,'all','updated',1,10);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: direct product RPC accepted AAL1'; END IF;
  PERFORM set_config('request.jwt.claims',base::text,true);
  IF public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: missing AAL'; END IF;
  PERFORM set_config('request.jwt.claims',(base||'{"aal":"aal2"}'::jsonb)::text,true);
  IF public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: no TOTP authentication method'; END IF;
  PERFORM set_config('request.jwt.claims',(strong||'{"amr":[{"method":"recovery"},{"method":"totp"}]}'::jsonb)::text,true);
  IF public.admin_mfa_eligible() OR public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: missing password proof'; END IF;
  PERFORM set_config('request.jwt.claims',strong::text,true);
  IF public.admin_has_permission('dashboard.read') OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: audit bypass'; END IF;
  -- Create the audited administrator session.
IF public.admin_record_signin() IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'FAIL: verified owner session creation';
END IF;

-- Verify permissions after the session has been created.
IF public.admin_has_permission('products.manage') IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'FAIL: verified owner permissions';
END IF;

-- Verify that the administrator session is accessible.
IF public.admin_session() IS NULL THEN
  RAISE EXCEPTION 'FAIL: verified owner session access';
END IF;
  -- A previously authorized session must not operate with downgraded authentication.
  PERFORM set_config('request.jwt.claims',(base||'{"aal":"aal1"}'::jsonb)::text,true);
  IF public.admin_has_permission('dashboard.read') OR public.admin_session() IS NOT NULL OR public.admin_record_signin()
    THEN RAISE EXCEPTION 'FAIL: downgraded grant'; END IF;
  PERFORM set_config('request.jwt.claims',strong::text,true);
  -- Revoke the existing administrator session.
IF public.admin_end_session() IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'FAIL: administrator session revocation';
END IF;

-- Confirm that the revoked session cannot be restored.
IF public.admin_record_signin() IS DISTINCT FROM FALSE THEN
  RAISE EXCEPTION 'FAIL: revoked grant revived';
END IF;

-- Confirm that access remains denied.
IF public.admin_session() IS NOT NULL THEN
  RAISE EXCEPTION 'FAIL: revoked session remains accessible';
END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin') <> audits_before+1
    THEN RAISE EXCEPTION 'FAIL: audit count'; END IF;
  -- A verified customer with simulated MFA is still a customer, not a staff member.
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF customer IS NOT NULL THEN
    PERFORM set_config('request.jwt.claim.sub',customer::text,true);
    PERFORM set_config('request.jwt.claims',(strong||jsonb_build_object('sub',customer,'session_id',k2))::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF public.admin_mfa_eligible() OR public.admin_record_signin() OR public.admin_session() IS NOT NULL
      OR NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'FAIL: customer isolation'; END IF;
    EXECUTE 'RESET ROLE';
  END IF;
END;$test$;
SELECT 'PASS - MFA assurance and password/TOTP methods, grants, direct RPC denial, audit, downgrade and revocation; customer isolation if fixture exists; changes rolled back' AS result;
ROLLBACK;
