-- Run in independent B immediately after A-admin begins.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='35s';
SET LOCAL application_name='nm-status-race-82-B';
DO $test$
DECLARE ref text; rejected boolean:=false; k constant uuid:='fa820001-0000-4000-8000-000000000001';
BEGIN
  SELECT order_reference INTO STRICT ref FROM public.orders WHERE checkout_key=k AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid';
  BEGIN PERFORM public.begin_checkout_test_payment(NULL,k,ref);
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='ORDER_NOT_PAYABLE' THEN rejected:=true; ELSE RAISE; END IF; END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: checkout initialized a cancelled order'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - B checkout rejected with ORDER_NOT_PAYABLE after order lock release' AS result;
