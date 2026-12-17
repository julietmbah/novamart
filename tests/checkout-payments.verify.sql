-- Development only. Requires an existing unpaid test order from Phase 5.5 with current stock/rates.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $test$
DECLARE o public.orders%ROWTYPE; p jsonb; p2 jsonb; ref text; denied boolean:=false; wrong_user uuid:=gen_random_uuid();
BEGIN
  IF has_function_privilege('anon','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE') OR has_function_privilege('anon','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE') OR has_function_privilege('authenticated','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'FAIL: payment permissions'; END IF;
  SELECT * INTO o FROM public.orders x WHERE x.status='pending_payment' AND x.payment_status='unpaid' AND NOT EXISTS(SELECT 1 FROM public.payments y WHERE y.order_id=x.id) ORDER BY x.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Create a fresh unpaid test order before running this test.'; END IF;
  BEGIN PERFORM public.begin_checkout_test_payment(wrong_user,o.checkout_key,o.order_reference); EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='ORDER_NOT_FOUND'; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: wrong account'; END IF;
  EXECUTE 'SET LOCAL ROLE service_role';
  p:=public.begin_checkout_test_payment(o.user_id,o.checkout_key,o.order_reference);
  p2:=public.begin_checkout_test_payment(o.user_id,o.checkout_key,o.order_reference);
  ref:=p->>'reference';
  IF p->>'created'<>'true' OR p2->>'created'<>'false' OR p2->>'reference' IS DISTINCT FROM ref OR (p->>'amount')::bigint IS DISTINCT FROM o.total_kobo THEN RAISE EXCEPTION 'FAIL: payment initialization'; END IF;
  IF public.record_verified_test_payment(o.user_id,o.checkout_key,ref,o.total_kobo+1,'99999999999999999999') THEN RAISE EXCEPTION 'FAIL: incorrect amount accepted'; END IF;
  IF NOT public.record_verified_test_payment(o.user_id,o.checkout_key,ref,o.total_kobo,'99999999999999999999') OR NOT public.record_verified_test_payment(o.user_id,o.checkout_key,ref,o.total_kobo,'99999999999999999999') THEN RAISE EXCEPTION 'FAIL: recording test payment'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM public.payments WHERE order_id=o.id)<>1 OR NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_reference=ref AND status='success' AND verified_at IS NOT NULL) OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=o.id AND status='pending_payment' AND payment_status='review_required') THEN RAISE EXCEPTION 'FAIL: test payment state'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 5.6 test payment state and permissions; changes rolled back' AS result;
