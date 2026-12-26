-- DEVELOPMENT ONLY. Stop NovaMart, ngrok and email worker. Rollback-only.
-- No existing orders or users required; no API calls or real payments.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $test$
DECLARE
  cat uuid; pid uuid; sm public.shipping_methods%ROWTYPE;
  marker text:='nm-phase92-'||replace(gen_random_uuid()::text,'-','');
  details jsonb; shipping jsonb; lines jsonb;
  a_key uuid:=gen_random_uuid(); b_key uuid:=gen_random_uuid(); c_key uuid:=gen_random_uuid();
  a_id uuid; b_id uuid; c_id uuid; a_order text; b_order text; c_order text;
  a jsonb; b jsonb; c jsonb; again jsonb;
  tx1 text; tx2 text; tx3 text; denied boolean:=false;
BEGIN
  IF has_function_privilege('anon','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: payment grants'; END IF;

  INSERT INTO public.categories(name,slug) VALUES('Phase 9.2 fixture',marker) RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
    VALUES(cat,'Temporary payment fixture',marker,upper(marker),'Rollback-only fixture',100000,4,'active') RETURNING id INTO pid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
    VALUES(marker,'Temporary test delivery',10000,'Lagos',1,2,true) RETURNING * INTO sm;
  details:=jsonb_build_object('email',marker||'@example.invalid','name','Payment Fixture','phone','08000000000','address1','Fixture Street','address2','','city','Ikeja','state','Lagos','postal','');
  shipping:=jsonb_build_object('id',sm.id,'code',sm.code,'name',sm.name,'description',sm.description,'fee_kobo',sm.fee_kobo,'currency',sm.currency,
    'destination_state',sm.destination_state,'min_delivery_days',sm.min_delivery_days,'max_delivery_days',sm.max_delivery_days);

  lines:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',1,'expectedPrice',100000));
  PERFORM public.create_checkout_order(NULL,a_key,repeat('a',64),details,shipping,lines);
  SELECT id,order_reference INTO STRICT a_id,a_order FROM public.orders WHERE checkout_key=a_key;
  a:=public.begin_checkout_test_payment(NULL,a_key,a_order);
  again:=public.begin_checkout_test_payment(NULL,a_key,a_order);
  IF a->>'created' IS DISTINCT FROM 'true' OR again->>'created' IS DISTINCT FROM 'false'
    OR a->>'reference' IS DISTINCT FROM again->>'reference' OR a->>'amount' IS DISTINCT FROM '110000'
    OR (SELECT count(*) FROM public.payments WHERE order_id=a_id)<>1
    OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>4
    OR (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 3
    THEN RAISE EXCEPTION 'FAIL: repeated initialization or reservation'; END IF;
  LOOP tx1:=((random()*9000000000000000)::bigint+1000000000000000)::text;
    EXIT WHEN NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=tx1); END LOOP;
  LOOP tx2:=((random()*9000000000000000)::bigint+1000000000000000)::text;
    EXIT WHEN tx2<>tx1 AND NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=tx2); END LOOP;
  LOOP tx3:=((random()*9000000000000000)::bigint+1000000000000000)::text;
    EXIT WHEN tx3 NOT IN (tx1,tx2) AND NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=tx3); END LOOP;

  EXECUTE 'SET LOCAL ROLE service_role';
  IF public.record_verified_test_payment(NULL,gen_random_uuid(),a->>'reference',110000,tx1)
    OR public.record_verified_test_payment(gen_random_uuid(),a_key,a->>'reference',110000,tx1)
    OR public.record_verified_test_payment(NULL,a_key,a->>'reference',110001,tx1)
    OR public.process_checkout_test_webhook(a->>'reference',110000,tx1,'bad')
    OR public.process_checkout_test_webhook(a->>'reference',110001,tx1,repeat('a',64))
    THEN RAISE EXCEPTION 'FAIL: wrong owner, key, amount or event hash'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=a_id AND payment_status='unpaid' AND inventory_finalized_at IS NULL)
    OR EXISTS(SELECT 1 FROM public.payment_webhook_events WHERE provider_reference=a->>'reference')
    OR EXISTS(SELECT 1 FROM public.checkout_test_receipt_emails WHERE order_id=a_id)
    THEN RAISE EXCEPTION 'FAIL: premature confirmation'; END IF;

  EXECUTE 'SET LOCAL ROLE service_role';
  -- Webhook first: the callback and changed-delivery-payload replay converge.
  IF NOT public.process_checkout_test_webhook(a->>'reference',110000,tx1,repeat('a',64))
    OR NOT public.record_verified_test_payment(NULL,a_key,a->>'reference',110000,tx1)
    OR NOT public.process_checkout_test_webhook(a->>'reference',110000,tx1,repeat('b',64))
    OR public.record_verified_test_payment(NULL,a_key,a->>'reference',110000,tx2)
    THEN RAISE EXCEPTION 'FAIL: replay or conflicting transaction'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>3
    OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=a_id AND status='confirmed' AND payment_status='paid' AND inventory_finalized_at IS NOT NULL)
    OR (SELECT count(*) FROM public.payment_webhook_events WHERE provider_reference=a->>'reference' AND status='processed')<>1
    OR (SELECT count(*) FROM public.checkout_test_receipt_emails WHERE order_id=a_id)<>1
    OR public.get_checkout_test_receipt(NULL,a_key,a->>'reference') IS NULL
    OR public.get_checkout_test_receipt(NULL,gen_random_uuid(),a->>'reference') IS NOT NULL
    THEN RAISE EXCEPTION 'FAIL: webhook/callback finalization or guest receipt isolation'; END IF;

  -- Late completion of B must not consume stock reserved for C.
  lines:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',2,'expectedPrice',100000));
  PERFORM public.create_checkout_order(NULL,b_key,repeat('b',64),details,shipping,lines);
  SELECT id,order_reference INTO STRICT b_id,b_order FROM public.orders WHERE checkout_key=b_key;
  b:=public.begin_checkout_test_payment(NULL,b_key,b_order);
  BEGIN PERFORM public.record_verified_test_payment(NULL,b_key,b->>'reference',210000,tx1);
  EXCEPTION WHEN unique_violation THEN denied:=true; END;
  IF NOT denied OR NOT EXISTS(SELECT 1 FROM public.payments WHERE order_id=b_id AND status='pending' AND verified_at IS NULL)
    THEN RAISE EXCEPTION 'FAIL: reused provider transaction'; END IF;
  UPDATE public.inventory_reservations r SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '5 minutes'
    FROM public.order_items i WHERE i.id=r.order_item_id AND i.order_id=b_id;
  denied:=false;
  BEGIN PERFORM public.begin_checkout_test_payment(NULL,b_key,b_order);
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='RESERVATION_EXPIRED' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: expired link reopened'; END IF;
  lines:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',3,'expectedPrice',100000));
  PERFORM public.create_checkout_order(NULL,c_key,repeat('c',64),details,shipping,lines);
  SELECT id,order_reference INTO STRICT c_id,c_order FROM public.orders WHERE checkout_key=c_key;
  c:=public.begin_checkout_test_payment(NULL,c_key,c_order);
  IF NOT public.process_checkout_test_webhook(b->>'reference',210000,tx2,repeat('c',64))
    OR NOT public.record_verified_test_payment(NULL,b_key,b->>'reference',210000,tx2)
    THEN RAISE EXCEPTION 'FAIL: review recording'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=b_id AND status='pending_payment' AND payment_status='review_required' AND inventory_finalized_at IS NULL)
    OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>3
    OR NOT EXISTS(SELECT 1 FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=c_id AND r.status='held' AND r.quantity=3)
    OR public.get_checkout_test_receipt(NULL,b_key,b->>'reference') IS NOT NULL
    OR EXISTS(SELECT 1 FROM public.checkout_test_receipt_emails WHERE order_id=b_id)
    THEN RAISE EXCEPTION 'FAIL: late payment review or competing reservation'; END IF;
  IF NOT public.record_verified_test_payment(NULL,c_key,c->>'reference',310000,tx3)
    THEN RAISE EXCEPTION 'FAIL: remaining order callback'; END IF;
  IF NOT public.process_checkout_test_webhook(c->>'reference',310000,tx3,repeat('d',64))
    THEN RAISE EXCEPTION 'FAIL: remaining order webhook'; END IF;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>0
    OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=c_id AND status='confirmed' AND payment_status='paid' AND inventory_finalized_at IS NOT NULL)
    OR (SELECT count(*) FROM public.checkout_test_receipt_emails WHERE order_id=c_id)<>1
    THEN RAISE EXCEPTION 'FAIL: remaining stock or post-review finalization'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 9.2 checkout attempts, verification, webhook replay, duplicate transaction, late payment review, stock and receipts; fixtures rolled back' AS result;
