-- Development only; no real provider calls. Roll back temporary updates.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $test$
DECLARE p public.payments%ROWTYPE; o public.orders%ROWTYPE; ref text; tx text:= '99999999999999999998'; fingerprint text:=repeat('a',64);
BEGIN
  IF has_function_privilege('anon','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE') OR has_function_privilege('authenticated','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE') THEN RAISE EXCEPTION 'FAIL: function permissions'; END IF;
  IF has_table_privilege('anon','public.payment_webhook_events','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.payment_webhook_events','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'FAIL: event permissions'; END IF;
  SELECT x.* INTO o FROM public.orders x WHERE x.status='pending_payment' AND x.payment_status='unpaid' AND NOT EXISTS(SELECT 1 FROM public.payments y WHERE y.order_id=x.id) ORDER BY x.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Create a fresh unpaid test order without clicking Pay now.'; END IF;
  ref:='NMTEST-'||replace(gen_random_uuid()::text,'-','');
  INSERT INTO public.payments(order_id,provider_reference,amount_kobo,currency,environment,status) VALUES(o.id,ref,o.total_kobo,'NGN','test','initialized') RETURNING * INTO p;
  EXECUTE 'SET LOCAL ROLE service_role';
  IF public.process_checkout_test_webhook(ref,p.amount_kobo+1,tx,fingerprint) THEN RAISE EXCEPTION 'FAIL: wrong amount'; END IF;
  IF public.process_checkout_test_webhook(ref,p.amount_kobo,tx,'bad') THEN RAISE EXCEPTION 'FAIL: bad hash'; END IF;
  IF NOT public.process_checkout_test_webhook(ref,p.amount_kobo,tx,fingerprint) OR NOT public.process_checkout_test_webhook(ref,p.amount_kobo,tx,repeat('b',64)) THEN RAISE EXCEPTION 'FAIL: webhook or replay'; END IF;
  IF NOT public.record_verified_test_payment(o.user_id,o.checkout_key,ref,p.amount_kobo,tx) THEN RAISE EXCEPTION 'FAIL: callback after webhook'; END IF;
  IF public.process_checkout_test_webhook(ref,p.amount_kobo,'123',fingerprint) THEN RAISE EXCEPTION 'FAIL: conflicting transaction'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM public.payment_webhook_events e WHERE e.provider_reference=ref AND e.status='processed')<>1 OR NOT EXISTS(SELECT 1 FROM public.payments t WHERE t.id=p.id AND t.status='success' AND t.verified_at IS NOT NULL) OR NOT EXISTS(SELECT 1 FROM public.orders x WHERE x.id=o.id AND x.status='pending_payment' AND x.payment_status='review_required') THEN RAISE EXCEPTION 'FAIL: event or payment state'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 5.7 webhook permissions, replay and payment state; changes rolled back' AS result;
