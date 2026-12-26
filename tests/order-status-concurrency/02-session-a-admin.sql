-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Run in A, then immediately run 03-session-b-admin.sql OR 03-session-b-checkout.sql in B.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='5s';
SET LOCAL application_name='nm-status-race-82-A';
DO $test$
DECLARE oid uuid; actor uuid; ctx jsonb; deadline timestamptz; blocked boolean:=false;
  session_key constant uuid:='fa820001-0000-4000-8000-000000000002';
BEGIN
  SELECT id INTO STRICT oid FROM public.orders WHERE checkout_key='fa820001-0000-4000-8000-000000000001' AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid';
  SELECT actor_id INTO STRICT actor FROM novamart_admin.staff_sessions WHERE session_id=session_key;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',session_key)::text,true);
  ctx:=public.admin_get_order_management(oid);
  IF NOT public.admin_change_order_status(oid,'pending_payment',(ctx->'detail'->>'updatedAt')::timestamptz,'cancelled','checkout_abandoned')
    THEN RAISE EXCEPTION 'FAIL: A did not cancel unpaid order'; END IF;
  EXECUTE 'RESET ROLE';
  deadline:=clock_timestamp()+interval '25 seconds';
  LOOP
    PERFORM pg_stat_clear_snapshot();
    SELECT EXISTS(SELECT 1 FROM pg_stat_activity s WHERE s.application_name='nm-status-race-82-B' AND s.pid<>pg_backend_pid() AND pg_backend_pid()=ANY(pg_blocking_pids(s.pid))) INTO blocked;
    EXIT WHEN blocked OR clock_timestamp()>=deadline;
    PERFORM pg_sleep(0.25);
  END LOOP;
  IF NOT blocked THEN RAISE EXCEPTION 'INCONCLUSIVE: no overlapping B lock wait observed; clean up and retry with independent sessions'; END IF;
END;$test$;
COMMIT;
SELECT 'PASS - A cancelled the order and observed B waiting on its order lock' AS result;
