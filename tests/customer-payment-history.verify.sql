-- Read-only SQL acceptance test using two verified accounts and actual test history.
-- Run as one block in Supabase SQL Editor as postgres. No temporary tables.
DO $test$
DECLARE x record; r jsonb; row_data jsonb; p1 jsonb; p2 jsonb; denied boolean:=false;
BEGIN
  IF has_function_privilege('anon','public.list_customer_test_payments(text,text,integer,integer)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.list_customer_test_payments(text,text,integer,integer)','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: payment history function grants'; END IF;

  WITH sample AS (
    SELECT o.user_id,o.order_reference,p.provider_reference,p.amount_kobo,
      (private.checkout_test_receipt_payload(o.id,p.provider_reference) IS NOT NULL
        AND p.provider_reference ~ '^NMTEST-[a-f0-9]{32}$') AS receipt_expected
    FROM public.payments p JOIN public.orders o ON o.id=p.order_id
      JOIN auth.users u ON u.id=o.user_id AND u.email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id)
    WHERE p.environment='test' AND p.currency='NGN' AND o.currency='NGN'
    ORDER BY (p.status='success' AND o.payment_status='paid' AND o.inventory_finalized_at IS NOT NULL) DESC,
      p.created_at DESC,p.id DESC LIMIT 1
  )
  SELECT s.*,
    (SELECT u.id FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) AND u.id<>s.user_id ORDER BY u.id LIMIT 1) AS other_user,
    (SELECT count(*) FROM public.payments p JOIN public.orders o ON o.id=p.order_id WHERE o.user_id=s.user_id
      AND p.environment='test' AND p.currency='NGN' AND o.currency='NGN') AS expected_total
  INTO x FROM sample s;
  IF NOT FOUND OR x.other_user IS NULL THEN
    RAISE EXCEPTION 'Need two verified accounts and at least one registered test payment.';
  END IF;

  EXECUTE 'SET LOCAL ROLE authenticated';
  IF current_user<>'authenticated' THEN RAISE EXCEPTION 'FAIL: authenticated role'; END IF;
  PERFORM set_config('request.jwt.claim.sub',x.user_id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',x.user_id,'role','authenticated')::text,true);
  r:=public.list_customer_test_payments('','all',1,8);
  IF (r->>'total')::bigint IS DISTINCT FROM x.expected_total OR (r->'summary'->>'attempts')::bigint IS DISTINCT FROM x.expected_total THEN
    RAISE EXCEPTION 'FAIL: owner payment totals';
  END IF;
  r:=public.list_customer_test_payments(x.provider_reference,'all',1,8);
  -- The reference is globally unique; exact row must appear in search results.
  SELECT v INTO row_data FROM jsonb_array_elements(r->'payments') v WHERE v->>'reference'=x.provider_reference;
  IF NOT FOUND OR row_data->>'orderNumber' IS DISTINCT FROM x.order_reference
     OR (row_data->>'amountKobo')::bigint IS DISTINCT FROM x.amount_kobo
     OR (row_data->>'testMode')::boolean IS DISTINCT FROM true
     OR (row_data->>'receiptAvailable')::boolean IS DISTINCT FROM x.receipt_expected
     OR row_data ? 'authorizationUrl' OR row_data ? 'authorization_url' OR row_data ? 'providerTransactionId'
     OR row_data ? 'checkoutKey' OR row_data ? 'userId' OR row_data ? 'contactEmail'
  THEN RAISE EXCEPTION 'FAIL: reference search, receipt eligibility or exposed fields'; END IF;

  r:=public.list_customer_test_payments(x.provider_reference,row_data->>'status',1,8);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'payments') v WHERE v->>'reference'=x.provider_reference) THEN
    RAISE EXCEPTION 'FAIL: payment status filter';
  END IF;
  r:=public.list_customer_test_payments(x.order_reference,'all',1,8);
  IF (r->>'total')::bigint<1 THEN RAISE EXCEPTION 'FAIL: order number search'; END IF;
  p1:=public.list_customer_test_payments('','all',1,1);
  p2:=public.list_customer_test_payments('','all',2,1);
  IF x.expected_total>1 AND (p1->'payments'->0->>'reference' IS NULL OR p2->'payments'->0->>'reference' IS NULL
     OR p1->'payments'->0->>'reference'=p2->'payments'->0->>'reference') THEN
    RAISE EXCEPTION 'FAIL: pagination';
  END IF;

  PERFORM set_config('request.jwt.claim.sub',x.other_user::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',x.other_user,'role','authenticated')::text,true);
  r:=public.list_customer_test_payments(x.provider_reference,'all',1,8);
  IF (r->>'total')::bigint IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'FAIL: other account payment exposed'; END IF;

  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  BEGIN PERFORM public.list_customer_test_payments('','all',1,8);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: missing identity allowed'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'PASS: customer payment history, filters, pagination, verified receipt eligibility, access isolation and missing identity protection.';
END;$test$;
