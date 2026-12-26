-- Run in A, then immediately run 03-session-b-admin.sql in independent B.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='5s';
SET LOCAL application_name='nm-status-race-82-A';
DO $test$
DECLARE ref text; payment jsonb; deadline timestamptz; blocked boolean:=false;
  k constant uuid:='fa820001-0000-4000-8000-000000000001';
BEGIN
  SELECT order_reference INTO STRICT ref FROM public.orders WHERE checkout_key=k AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid';
  payment:=public.begin_checkout_test_payment(NULL,k,ref);
  IF payment->>'created' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAIL: A did not initialize test payment'; END IF;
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
SELECT 'PASS - A created payment/hold and observed admin B waiting on its order lock' AS result;
