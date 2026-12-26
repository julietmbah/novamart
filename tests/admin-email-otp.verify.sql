-- Trusted SQL Editor in the isolated development/test project only.
-- Requires a confirmed active staff member with an existing Auth session.
-- Simulated provider claims, no real OTP delivery. All changes roll back.
BEGIN;
SET LOCAL statement_timeout='40s';
SET LOCAL lock_timeout='5s';
DO $test$
DECLARE staff uuid; sid uuid; recipient text; claims jsonb; result jsonb; n bigint;
BEGIN
  SELECT m.user_id,s.id,u.email INTO staff,sid,recipient
    FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    JOIN auth.sessions s ON s.user_id=u.id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL
    ORDER BY s.created_at DESC NULLS LAST LIMIT 1;
  IF staff IS NULL THEN RAISE EXCEPTION 'Sign in with the test owner account first; no active fixture session found.'; END IF;
  IF has_function_privilege('authenticated','public.admin_email_otp_issue(uuid,uuid,text)','EXECUTE') OR
     has_function_privilege('anon','public.admin_email_otp_verify(text)','EXECUTE') OR
     NOT has_function_privilege('service_role','public.admin_email_otp_issue(uuid,uuid,text)','EXECUTE') OR
     NOT has_function_privilege('authenticated','public.admin_email_otp_verify(text)','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: OTP grants'; END IF;
  UPDATE novamart_admin.email_otp_policy SET enabled=true;
  -- If Phase 10.1 is installed, explicitly test the legacy combined mode.
  IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='novamart_admin'
      AND table_name='email_otp_policy' AND column_name='email_only') THEN
    EXECUTE 'UPDATE novamart_admin.email_otp_policy SET email_only=false';
  END IF;
  DELETE FROM novamart_admin.staff_sessions WHERE session_id=sid;
  DELETE FROM novamart_admin.email_otp_challenges WHERE actor_id=staff;
  SELECT count(*) INTO n FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin';
  claims:=jsonb_build_object('sub',staff,'session_id',sid,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb);
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',claims::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_email_otp_status()<>'required' OR public.admin_record_signin() OR public.admin_has_permission('dashboard.read')
  THEN RAISE EXCEPTION 'FAIL: email step bypass'; END IF;
  EXECUTE 'RESET ROLE';
  result:=public.admin_email_otp_issue(staff,sid,'000123');
  IF result->>'status'<>'issued' OR result->>'email'<>recipient THEN RAISE EXCEPTION 'FAIL: issuance'; END IF;
  IF (SELECT expires_at-issued_at FROM novamart_admin.email_otp_challenges WHERE actor_id=staff)<>interval '10 minutes' THEN RAISE EXCEPTION 'FAIL: expiry'; END IF;
  IF public.admin_email_otp_issue(staff,sid,'000456')->>'status'<>'cooldown' THEN RAISE EXCEPTION 'FAIL: cooldown'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims',(claims||'{"aal":"aal1"}')::text,true);
  IF public.admin_email_otp_verify('000123')<>'denied' THEN RAISE EXCEPTION 'FAIL: password only'; END IF;
  PERFORM set_config('request.jwt.claims',claims::text,true);
  FOR i IN 1..4 LOOP
    IF public.admin_email_otp_verify('999999')<>'invalid' THEN RAISE EXCEPTION 'FAIL: invalid code'; END IF;
  END LOOP;
  IF public.admin_email_otp_verify('999999')<>'limited' OR public.admin_email_otp_verify('000123')<>'limited' THEN RAISE EXCEPTION 'FAIL: attempt limit'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE novamart_admin.email_otp_challenges SET issued_at=clock_timestamp()-interval '61 seconds' WHERE actor_id=staff;
  IF public.admin_email_otp_issue(staff,sid,'000456')->>'status'<>'issued' THEN RAISE EXCEPTION 'FAIL: resend'; END IF;
  UPDATE novamart_admin.email_otp_challenges SET expires_at=clock_timestamp()-interval '1 second' WHERE actor_id=staff;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_email_otp_verify('000456')<>'expired' THEN RAISE EXCEPTION 'FAIL: expired code'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE novamart_admin.email_otp_challenges SET issued_at=clock_timestamp()-interval '61 seconds' WHERE actor_id=staff;
  IF public.admin_email_otp_issue(staff,sid,'000789')->>'status'<>'issued' THEN RAISE EXCEPTION 'FAIL: new code'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_email_otp_verify('000456')<>'invalid' THEN RAISE EXCEPTION 'FAIL: old code accepted'; END IF;
  IF public.admin_email_otp_verify('000789')<>'verified' THEN RAISE EXCEPTION 'FAIL: correct code'; END IF;
  IF NOT public.admin_has_permission('dashboard.read') OR public.admin_session() IS NULL THEN RAISE EXCEPTION 'FAIL: access'; END IF;
  IF public.admin_email_otp_verify('000789')<>'restart' THEN RAISE EXCEPTION 'FAIL: replay'; END IF;
  IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: signout'; END IF;
  IF public.admin_record_signin() OR public.admin_has_permission('dashboard.read') THEN RAISE EXCEPTION 'FAIL: revoked access'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin')<>n+1 THEN RAISE EXCEPTION 'FAIL: audit'; END IF;
END;$test$;
SELECT 'PASS - email OTP issue isolation, 10-minute expiry, cooldown, attempts, resend, replay, MFA, audit and revocation; fixtures rolled back' AS result;
ROLLBACK;
