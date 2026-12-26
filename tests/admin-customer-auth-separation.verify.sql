-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Run as one query in Supabase SQL Editor after the 7.4.7.1 migration.
-- Simulates verified JWT identities. All grants, audits and fixture changes roll back.
BEGIN;
DO $test$
DECLARE
  staff uuid; customer uuid; k uuid:=gen_random_uuid(); other_k uuid:=gen_random_uuid();
  before_count bigint; c text; denied boolean;
BEGIN
  SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF staff IS NULL OR customer IS NULL THEN RAISE EXCEPTION 'Need an active verified super administrator and verified ordinary customer'; END IF;
  IF has_table_privilege('authenticated','novamart_admin.staff_sessions','SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon','novamart_admin.staff_sessions','SELECT,INSERT,UPDATE,DELETE')
     OR has_function_privilege('anon','public.customer_session_allowed()','EXECUTE')
     OR has_function_privilege('anon','public.admin_end_session()','EXECUTE')
     OR has_function_privilege('anon','public.admin_revoke_my_sessions()','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: session grants'; END IF;
  SELECT count(*) INTO before_count FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',k)::text,true);
  IF public.customer_session_allowed() OR public.admin_session() IS NOT NULL OR public.admin_has_permission('products.manage')
  THEN RAISE EXCEPTION 'FAIL: unregistered staff session or staff customer eligibility'; END IF;
  IF NOT public.admin_record_signin() OR NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: staff registration'; END IF;
  IF public.admin_session() IS NULL OR NOT public.admin_has_permission('products.manage') THEN RAISE EXCEPTION 'FAIL: audited staff session'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id=staff) OR EXISTS(SELECT 1 FROM public.customer_shopping WHERE user_id=staff)
    OR EXISTS(SELECT 1 FROM public.orders WHERE user_id=staff) OR EXISTS(SELECT 1 FROM public.customer_addresses WHERE user_id=staff)
  THEN RAISE EXCEPTION 'FAIL: staff customer row visibility'; END IF;
  FOREACH c IN ARRAY ARRAY[
    format('SELECT public.mutate_customer_shopping(%L,NULL)',staff),
    format('SELECT public.mutate_customer_address(%L,NULL)',staff),
    'SELECT public.list_customer_orders(NULL,NULL,1,8)',
    'SELECT public.get_customer_order_detail(NULL)',
    'SELECT public.list_customer_test_payments(NULL,NULL,1,8)'
  ] LOOP
    denied:=false;
    BEGIN EXECUTE c; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL: staff reached customer RPC %',c; END IF;
  END LOOP;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=staff AND event='admin_signin')<>before_count+1
  THEN RAISE EXCEPTION 'FAIL: exactly once staff sign-in audit'; END IF;
  -- Logout tombstone prevents re-registering the same JWT session.
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: end session'; END IF;
  IF public.admin_record_signin() OR public.admin_session() IS NOT NULL
  THEN RAISE EXCEPTION 'FAIL: revoked session accepted'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',other_k)::text,true);
  IF public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: grant reused by other session'; END IF;
  IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: independent staff session'; END IF;
  IF NOT public.admin_revoke_my_sessions() THEN RAISE EXCEPTION 'FAIL: revoke sessions'; END IF;
  IF public.admin_has_permission('dashboard.read') THEN RAISE EXCEPTION 'FAIL: recovery revocation'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id','invalid')::text,true);
  IF public.admin_record_signin() OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: invalid session key'; END IF;
  PERFORM set_config('request.jwt.claim.sub',customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',k)::text,true);
  IF NOT public.customer_session_allowed() OR public.admin_record_signin() OR public.admin_session() IS NOT NULL
  THEN RAISE EXCEPTION 'FAIL: customer eligibility or admin escalation'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=customer) THEN RAISE EXCEPTION 'FAIL: verified customer profile access'; END IF;
  EXECUTE 'RESET ROLE';
  -- Inactive memberships remain staff accounts; revocation does not turn them into customers.
  UPDATE novamart_admin.members SET active=false WHERE user_id=staff;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  IF public.customer_session_allowed() OR public.admin_record_signin() OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: inactive staff'; END IF;
  EXECUTE 'RESET ROLE';
  -- Trusted service calls must also refuse attaching new checkout operations to a staff identity.
  EXECUTE 'SET LOCAL ROLE service_role';
  FOREACH c IN ARRAY ARRAY[
    format('SELECT public.create_checkout_order(%L,NULL,NULL,NULL,NULL,NULL)',staff),
    format('SELECT public.begin_checkout_test_payment(%L,NULL,NULL)',staff)
  ] LOOP
    denied:=false;
    BEGIN EXECUTE c; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL: service checkout accepted staff identity'; END IF;
  END LOOP;
  EXECUTE 'RESET ROLE';
END;$test$;
ROLLBACK;
SELECT 'PASS - customer/staff classification, audited session grants, revocation, RLS, RPC and checkout isolation; fixtures rolled back' AS result;
