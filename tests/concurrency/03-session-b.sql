-- Run in a second independent SQL editor while 02-session-a.sql is running.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='35s';
SET LOCAL application_name='nm-concurrency-582-B';
DO $test$
DECLARE
  k constant uuid:='fa582001-0000-4000-8000-000000000002';
  ref text; denied boolean:=false;
BEGIN
  SELECT order_reference INTO STRICT ref FROM public.orders WHERE checkout_key=k AND user_id IS NULL AND contact_email='nm-concurrency-582@example.com';
  BEGIN
    PERFORM public.begin_checkout_test_payment(NULL,k,ref);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='STOCK_UNAVAILABLE' THEN denied:=true; ELSE RAISE; END IF;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: B was not rejected for insufficient stock'; END IF;
END;$test$;
COMMIT;
SELECT 'PASS - session B rejected with STOCK_UNAVAILABLE after lock release' AS result;
