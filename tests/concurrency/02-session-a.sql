-- Run in SQL editor A, then IMMEDIATELY run 03-session-b.sql in independent editor B.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='5s';
SET LOCAL application_name='nm-concurrency-582-A';
DO $test$
DECLARE
  k constant uuid:='fa582001-0000-4000-8000-000000000001';
  ref text; payment jsonb; deadline timestamptz; blocked boolean:=false;
BEGIN
  SELECT order_reference INTO STRICT ref FROM public.orders WHERE checkout_key=k AND user_id IS NULL AND contact_email='nm-concurrency-582@example.com';
  payment:=public.begin_checkout_test_payment(NULL,k,ref);
  IF payment->>'created' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAIL: A did not create a fresh reservation'; END IF;
  -- A holds the same catalogue row lock as the real payment flow until COMMIT.
  -- Wait for evidence that the independent B request is actually blocked by A.
  deadline:=clock_timestamp()+interval '25 seconds';
  LOOP
    PERFORM pg_stat_clear_snapshot();
    SELECT EXISTS(SELECT 1 FROM pg_stat_activity s WHERE s.application_name='nm-concurrency-582-B' AND s.pid<>pg_backend_pid() AND pg_backend_pid()=ANY(pg_blocking_pids(s.pid))) INTO blocked;
    EXIT WHEN blocked OR clock_timestamp()>=deadline;
    PERFORM pg_sleep(0.25);
  END LOOP;
  IF NOT blocked THEN RAISE EXCEPTION 'INCONCLUSIVE: no overlapping B lock wait observed; clean up and retry with independent sessions'; END IF;
END;$test$;
COMMIT;
SELECT 'PASS - session A reserved 3 and observed session B waiting on its lock' AS result;
