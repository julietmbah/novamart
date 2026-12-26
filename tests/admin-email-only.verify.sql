-- Trusted SQL Editor in the isolated development/test project only.
-- Requires a confirmed active staff member with an existing Auth session.
-- Simulated provider claims, no real OTP delivery. All changes roll back.
BEGIN;
SET LOCAL statement_timeout='40s';
SET LOCAL lock_timeout='5s';
DO $test$
DECLARE staff uuid; sid uuid; recipient text; claims jsonb; result jsonb; n bigint; rejected boolean; customer uuid;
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
     NOT has_function_privilege('authenticated','public.admin_email_otp_verify(text)','EXECUTE') OR
     has_function_privilege('service_role','public.admin_email_otp_verify(text)','EXECUTE') OR
     has_function_privilege('authenticated','novamart_admin.password_verified()','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: OTP grants'; END IF;
  UPDATE novamart_admin.email_otp_policy SET enabled=true,email_only=true;
  DELETE FROM novamart_admin.staff_sessions WHERE session_id=sid;
  DELETE FROM novamart_admin.email_otp_challenges WHERE actor_id=staff;
  SELECT count(*) INTO n FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin';
  claims:=jsonb_build_object('sub',staff,'session_id',sid,'role','authenticated','aal','aal1','amr','[{"method":"password"}]'::jsonb);
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',claims::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_email_otp_status()<>'email_required' OR public.admin_record_signin() OR public.admin_has_permission('dashboard.read') OR public.admin_session() IS NOT NULL
  THEN RAISE EXCEPTION 'FAIL: email step bypass'; END IF;
  -- A previous authenticator proof is not a substitute for the email code.
  PERFORM set_config('request.jwt.claims',(claims||'{"aal":"aal2","amr":[{"method":"password"},{"method":"totp"}]}')::text,true);
  IF public.admin_record_signin() OR public.admin_has_permission('dashboard.read') THEN
    RAISE EXCEPTION 'FAIL: old authenticator grant bypass'; END IF;
  PERFORM set_config('request.jwt.claims',claims::text,true);
  rejected:=false;
  BEGIN PERFORM public.admin_dashboard_analytics(7);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: direct admin analytics before email verification'; END IF;
  EXECUTE 'RESET ROLE';
  result:=public.admin_email_otp_issue(staff,sid,'000123');
  IF result->>'status'<>'issued' OR result->>'email'<>recipient THEN RAISE EXCEPTION 'FAIL: issuance'; END IF;
  IF (SELECT expires_at-issued_at FROM novamart_admin.email_otp_challenges WHERE actor_id=staff)<>interval '10 minutes' THEN RAISE EXCEPTION 'FAIL: expiry'; END IF;
  IF public.admin_email_otp_issue(staff,sid,'000456')->>'status'<>'cooldown' THEN RAISE EXCEPTION 'FAIL: cooldown'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims',(claims||'{"amr":[{"method":"otp"}]}')::text,true);
  IF public.admin_email_otp_verify('000123')<>'denied' THEN RAISE EXCEPTION 'FAIL: missing password proof'; END IF;
  PERFORM set_config('request.jwt.claims',(claims||jsonb_build_object('session_id',gen_random_uuid()))::text,true);
  IF public.admin_email_otp_verify('000123')<>'restart' OR public.admin_has_permission('dashboard.read')
    THEN RAISE EXCEPTION 'FAIL: cross-session verification'; END IF;
  PERFORM set_config('request.jwt.claims',claims::text,true);
  FOR i IN 1..4 LOOP
    IF public.admin_email_otp_verify('999999')<>'invalid' THEN RAISE EXCEPTION 'FAIL: invalid code'; END IF;
  END LOOP;
  IF public.admin_email_otp_verify('999999')<>'limited' THEN RAISE EXCEPTION 'FAIL: fifth attempt'; END IF;
  IF public.admin_email_otp_verify('000123')<>'limited' THEN RAISE EXCEPTION 'FAIL: attempt limit'; END IF;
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
  PERFORM set_config('request.jwt.claims',(claims||'{"amr":[{"method":"otp"}]}')::text,true);
  IF public.admin_has_permission('dashboard.read') OR public.admin_session() IS NOT NULL
    THEN RAISE EXCEPTION 'FAIL: missing password on granted session'; END IF;
  PERFORM set_config('request.jwt.claims',claims::text,true);
  IF public.admin_email_otp_verify('000789')<>'restart' THEN RAISE EXCEPTION 'FAIL: replay'; END IF;
  IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: signout'; END IF;
  IF public.admin_record_signin() OR public.admin_has_permission('dashboard.read') THEN RAISE EXCEPTION 'FAIL: revoked access'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin')<>n+1 THEN RAISE EXCEPTION 'FAIL: audit'; END IF;
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF customer IS NOT NULL THEN
    PERFORM set_config('request.jwt.claim.sub',customer::text,true);
    PERFORM set_config('request.jwt.claims',(claims||jsonb_build_object('sub',customer,'session_id',gen_random_uuid()))::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF public.admin_email_otp_status()<>'denied' OR public.admin_email_otp_verify('000789')<>'denied' OR
      public.admin_has_permission('dashboard.read') OR NOT public.customer_session_allowed()
      THEN RAISE EXCEPTION 'FAIL: customer isolation'; END IF;
    EXECUTE 'RESET ROLE';
  END IF;
END;$test$;
SELECT 'PASS - password + email OTP, 10-minute expiry, session isolation, rate limits, RPC denial, replay, audit and revocation; customer isolation if fixture exists; changes rolled back' AS result;
ROLLBACK;
