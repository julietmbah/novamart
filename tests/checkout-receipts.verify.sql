-- Read-only live acceptance check. Run after installing 5.9 and completing
-- at least one newly finalized test order. No credentials or customer PII output.
BEGIN;
DO $test$
DECLARE o public.orders%ROWTYPE; j public.checkout_test_receipt_emails%ROWTYPE; r jsonb; wrong uuid:=gen_random_uuid();
BEGIN
  IF has_function_privilege('anon','public.get_checkout_test_receipt(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.get_checkout_test_receipt(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.claim_checkout_test_receipt_email(text[])','EXECUTE')
     OR has_function_privilege('authenticated','public.claim_checkout_test_receipt_email(text[])','EXECUTE')
     OR has_function_privilege('authenticated','public.finish_checkout_test_receipt_email(uuid,uuid,text,text)','EXECUTE')
     OR has_table_privilege('anon','public.checkout_test_receipt_emails','SELECT')
     OR has_table_privilege('authenticated','public.checkout_test_receipt_emails','SELECT') THEN
    RAISE EXCEPTION 'FAIL: receipt/outbox privileges exposed';
  END IF;
  SELECT e.* INTO j FROM public.checkout_test_receipt_emails e
  JOIN public.orders t ON t.id=e.order_id WHERE t.payment_status='paid'
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=t.user_id)
  ORDER BY e.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Complete a new successful test order after applying Phase 5.9, then rerun.'; END IF;
  SELECT * INTO o FROM public.orders WHERE id=j.order_id;
  r:=public.get_checkout_test_receipt(o.user_id,o.checkout_key,j.receipt->>'paymentReference');
  IF r IS NULL OR (r->'receipt'->>'testMode')::boolean IS DISTINCT FROM true
     OR (r->'receipt'->>'totalKobo')::bigint IS DISTINCT FROM o.total_kobo
     OR r->'receipt'->>'receiptNumber' IS DISTINCT FROM 'NMR-'||substring(o.order_reference from 4)
     OR (r->>'attemptMatches')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: valid confirmed receipt missing or mismatched';
  END IF;
  IF public.get_checkout_test_receipt(wrong,o.checkout_key,j.receipt->>'paymentReference') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: cross-account receipt access';
  END IF;
  IF o.user_id IS NULL THEN
    IF public.get_checkout_test_receipt(NULL,wrong,j.receipt->>'paymentReference') IS NOT NULL
       OR public.get_checkout_test_receipt(NULL,NULL,j.receipt->>'paymentReference') IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: guest receipt requires correct checkout key';
    END IF;
  ELSE
    r:=public.get_checkout_test_receipt(o.user_id,wrong,j.receipt->>'paymentReference');
    IF r IS NULL OR (r->>'attemptMatches')::boolean IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'FAIL: registered receipt lookup or stale key guard';
    END IF;
    IF public.get_checkout_test_receipt(NULL,o.checkout_key,j.receipt->>'paymentReference') IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: registered receipt available to guest';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders u JOIN public.payments p ON p.order_id=u.id
    WHERE (u.payment_status<>'paid' OR u.inventory_finalized_at IS NULL)
    AND p.environment='test' AND public.get_checkout_test_receipt(u.user_id,u.checkout_key,p.provider_reference) IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: non-finalized receipt accessible';
  END IF;
  IF (SELECT count(*) FROM public.checkout_test_receipt_emails WHERE order_id=o.id)<>1 THEN
    RAISE EXCEPTION 'FAIL: duplicate confirmation job';
  END IF;
  RAISE NOTICE 'PASS: receipt security, totals, finalized-only access and one confirmation email job.';
END;$test$;
ROLLBACK;
SELECT status,count(*) AS confirmation_email_jobs FROM public.checkout_test_receipt_emails GROUP BY status ORDER BY status;
