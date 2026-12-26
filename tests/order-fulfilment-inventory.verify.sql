-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY: stop NovaMart and ngrok. All fixtures roll back.
-- Needs one verified ordinary customer and one active verified super administrator.
-- Synthetic provider responses only: no Paystack calls, emails or actual deliveries.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
DO $test$
DECLARE
  staff uuid; customer uuid; sess uuid:=gen_random_uuid();
  cat uuid; pid uuid; vp uuid; vid uuid; sm public.shipping_methods%ROWTYPE;
  marker text:='nm-phase85-'||replace(gen_random_uuid()::text,'-','');
  details jsonb; shipping jsonb; lines jsonb; cart jsonb; rival_lines jsonb;
  cancelled_key uuid:=gen_random_uuid(); paid_key uuid:=gen_random_uuid();
  rival_key uuid:=gen_random_uuid(); rejected_key uuid:=gen_random_uuid();
  cancelled_id uuid; paid_id uuid; rival_id uuid; rejected_id uuid;
  cancelled_ref text; paid_ref text; rival_ref text; rejected_ref text;
  result jsonb; attempt jsonb; rival_attempt jsonb; ref text; txn text;
  version timestamptz; ctx jsonb; code text; receipt jsonb; snapshot jsonb; after_snapshot jsonb;
  new_cart jsonb; denied boolean; stage integer;
  today date:=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date;
  previous_states text[]:=ARRAY['confirmed','processing','shipped'];
  next_states text[]:=ARRAY['processing','shipped','delivered'];
  reasons text[]:=ARRAY['preparing_order','dispatch_recorded','delivery_confirmed'];
BEGIN
  SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY u.id LIMIT 1;
  IF staff IS NULL OR customer IS NULL THEN
    RAISE EXCEPTION 'This test needs a verified customer and an active verified super administrator.';
  END IF;
  INSERT INTO public.categories(name,slug) VALUES('Phase 8.5 fixture',marker) RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
    VALUES(cat,'Temporary base item',marker||'-base',upper(marker)||'-B','Rollback-only fixture',100000,6,'active') RETURNING id INTO pid;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status,has_variants)
    VALUES(cat,'Temporary variant item',marker||'-variant',upper(marker)||'-P','Rollback-only fixture',120000,0,'active',true) RETURNING id INTO vp;
  INSERT INTO public.product_variants(product_id,sku,options,price,stock_quantity)
    VALUES(vp,upper(marker)||'-V','{"size":"M"}',120000,5) RETURNING id INTO vid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
    VALUES(marker,'Temporary test delivery',10000,'Lagos',1,2,true) RETURNING * INTO sm;
  details:=jsonb_build_object('email',marker||'@example.invalid','name','Phase 8.5 Fixture','phone','08000000000','address1','Fixture Street','address2','','city','Ikeja','state','Lagos','postal','');
  shipping:=jsonb_build_object('id',sm.id,'code',sm.code,'name',sm.name,'description',sm.description,'fee_kobo',sm.fee_kobo,'currency',sm.currency,
    'destination_state',sm.destination_state,'min_delivery_days',sm.min_delivery_days,'max_delivery_days',sm.max_delivery_days);
  lines:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',2,'expectedPrice',100000),
    jsonb_build_object('productId',vp,'variantId',vid,'quantity',3,'expectedPrice',120000));
  cart:=jsonb_build_array((lines->0)-'expectedPrice',(lines->1)-'expectedPrice');
  INSERT INTO public.customer_shopping AS cs(user_id,items) VALUES(customer,cart)
    ON CONFLICT(user_id) DO UPDATE SET items=excluded.items,revision=cs.revision+1;

  -- The same account cart may be checked out again after a safe unpaid cancellation.
  result:=public.create_checkout_order(customer,cancelled_key,repeat('a',64),details,shipping,lines);
  SELECT id,order_reference,updated_at INTO STRICT cancelled_id,cancelled_ref,version FROM public.orders WHERE checkout_key=cancelled_key;
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',sess)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_record_signin() OR NOT public.admin_change_order_status(cancelled_id,'pending_payment',version,'cancelled','checkout_abandoned')
    THEN RAISE EXCEPTION 'FAIL: cancellation'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT items FROM public.customer_shopping WHERE user_id=customer) IS DISTINCT FROM cart
    OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=cancelled_id)
    OR EXISTS(SELECT 1 FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=cancelled_id)
    OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>6
    OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>5 THEN RAISE EXCEPTION 'FAIL: unpaid cancellation changed stock/cart'; END IF;
  denied:=false;
  BEGIN PERFORM public.begin_checkout_test_payment(customer,cancelled_key,cancelled_ref);
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='ORDER_NOT_PAYABLE' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: cancelled checkout reopened'; END IF;
  result:=public.create_checkout_order(customer,paid_key,repeat('b',64),details,shipping,lines);
  SELECT id,order_reference INTO STRICT paid_id,paid_ref FROM public.orders WHERE checkout_key=paid_key;
  IF paid_id=cancelled_id OR paid_ref=cancelled_ref THEN RAISE EXCEPTION 'FAIL: reused cancelled order'; END IF;
  IF public.create_checkout_order(customer,paid_key,repeat('b',64),details,shipping,lines) IS DISTINCT FROM result
    THEN RAISE EXCEPTION 'FAIL: duplicate order creation'; END IF;

  attempt:=public.begin_checkout_test_payment(customer,paid_key,paid_ref); ref:=attempt->>'reference';
  result:=public.begin_checkout_test_payment(customer,paid_key,paid_ref);
  IF attempt->>'created' IS DISTINCT FROM 'true' OR result->>'created' IS DISTINCT FROM 'false' OR result->>'reference' IS DISTINCT FROM ref
    THEN RAISE EXCEPTION 'FAIL: duplicate payment attempt'; END IF;
  -- Active unpaid reservation cannot be cancelled or fulfilled as a paid order.
  SELECT updated_at INTO version FROM public.orders WHERE id=paid_id;
  EXECUTE 'SET LOCAL ROLE authenticated';
  ctx:=public.admin_get_order_management(paid_id);
  IF ctx->'control'->>'blocker' IS DISTINCT FROM 'payment_attempt' OR ctx->'control'->>'nextStatus' IS NOT NULL
    THEN RAISE EXCEPTION 'FAIL: payment-attempt guard'; END IF;
  denied:=false;
  BEGIN PERFORM public.admin_change_order_status(paid_id,'pending_payment',version,'cancelled','checkout_abandoned');
  EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM='ADMIN_ORDER_TRANSITION_BLOCKED' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: cancellation of active attempt'; END IF;
  EXECUTE 'RESET ROLE';

  -- Another order holds the remaining variant stock and three base units.
  rival_lines:=jsonb_build_array((lines->0)||'{"quantity":3}',(lines->1)||'{"quantity":2}');
  result:=public.create_checkout_order(NULL,rival_key,repeat('c',64),details,shipping,rival_lines);
  SELECT id,order_reference INTO STRICT rival_id,rival_ref FROM public.orders WHERE checkout_key=rival_key;
  rival_attempt:=public.begin_checkout_test_payment(NULL,rival_key,rival_ref);
  IF rival_attempt->>'created' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAIL: competing hold'; END IF;
  result:=public.create_checkout_order(NULL,rejected_key,repeat('d',64),details,shipping,jsonb_build_array(lines->1));
  SELECT id,order_reference INTO STRICT rejected_id,rejected_ref FROM public.orders WHERE checkout_key=rejected_key;
  denied:=false;
  BEGIN PERFORM public.begin_checkout_test_payment(NULL,rejected_key,rejected_ref);
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='STOCK_UNAVAILABLE' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=rejected_id)
    OR EXISTS(SELECT 1 FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=rejected_id)
    OR (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 1
    OR (SELECT available FROM public.checkout_available_stock(ARRAY[vp]) WHERE variant_id=vid) IS DISTINCT FROM 0
    THEN RAISE EXCEPTION 'FAIL: oversell or held availability'; END IF;

  LOOP txn:=((random()*9000000000000000)::bigint+1000000000000000)::text;
    EXIT WHEN NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=txn); END LOOP;
  IF public.record_verified_test_payment(customer,paid_key,ref,(attempt->>'amount')::bigint+1,txn)
    OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>6
    OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>5
    OR (SELECT items FROM public.customer_shopping WHERE user_id=customer) IS DISTINCT FROM cart
    OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=paid_id AND status='pending_payment' AND payment_status='unpaid' AND inventory_finalized_at IS NULL)
    THEN RAISE EXCEPTION 'FAIL: unverified payment changed records'; END IF;
  -- Callback finalizes exactly once, then webhook and subsequent callbacks replay safely.
  IF NOT public.record_verified_test_payment(customer,paid_key,ref,(attempt->>'amount')::bigint,txn)
    OR NOT public.process_checkout_test_webhook(ref,(attempt->>'amount')::bigint,txn,repeat('a',64))
    THEN RAISE EXCEPTION 'FAIL: verified payment'; END IF;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>4
    OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>2
    OR (SELECT stock_quantity FROM public.products WHERE id=vp)<>0
    OR (SELECT items FROM public.customer_shopping WHERE user_id=customer) IS DISTINCT FROM '[]'::jsonb
    OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=paid_id AND status='confirmed' AND payment_status='paid' AND inventory_finalized_at IS NOT NULL)
    OR (SELECT count(*) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=paid_id AND r.status='consumed' AND r.quantity=i.quantity)<>2
    OR (SELECT count(*) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=rival_id AND r.status='held' AND r.quantity=i.quantity)<>2
    OR (SELECT count(*) FROM public.payments WHERE order_id=paid_id)<>1
    OR (SELECT count(*) FROM public.checkout_test_receipt_emails WHERE order_id=paid_id)<>1
    THEN RAISE EXCEPTION 'FAIL: stock finalization, cart or receipt job'; END IF;
  receipt:=public.get_checkout_test_receipt(customer,paid_key,ref);
  IF receipt->'receipt'->>'orderNumber' IS DISTINCT FROM paid_ref THEN RAISE EXCEPTION 'FAIL: paid receipt'; END IF;
  -- New shopping must not be erased by subsequent callbacks, even after delivery.
  new_cart:=jsonb_build_array(((lines->0)-'expectedPrice')||'{"quantity":1}');
  UPDATE public.customer_shopping SET items=new_cart,revision=revision+1 WHERE user_id=customer;
  SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY id) FROM public.orders o WHERE id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'items',(SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM public.order_items i WHERE order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'cart',(SELECT to_jsonb(cs) FROM public.customer_shopping cs WHERE user_id=customer),
    'jobs',(SELECT jsonb_agg(to_jsonb(e)) FROM public.checkout_test_receipt_emails e WHERE order_id=paid_id)) INTO snapshot;
  SELECT updated_at INTO version FROM public.orders WHERE id=paid_id;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_save_order_fulfilment(paid_id,'confirmed',version,0,'courier_demo',today+2)
    THEN RAISE EXCEPTION 'FAIL: shipment save'; END IF;
  ctx:=public.admin_get_order_fulfilment(paid_id);
  code:=ctx->'shipment'->>'trackingReference';
  IF code IS NULL OR code !~ '^NM-TRK-[0-9A-F]{20}$' THEN RAISE EXCEPTION 'FAIL: tracking'; END IF;
  EXECUTE 'RESET ROLE';
  FOR stage IN 1..3 LOOP
    SELECT updated_at INTO version FROM public.orders WHERE id=paid_id;
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF NOT public.admin_change_order_status(paid_id,previous_states[stage],version,next_states[stage],reasons[stage])
      THEN RAISE EXCEPTION 'FAIL: delivery stage %',stage; END IF;
    EXECUTE 'RESET ROLE';
    IF NOT public.record_verified_test_payment(customer,paid_key,ref,(attempt->>'amount')::bigint,txn)
      OR NOT public.process_checkout_test_webhook(ref,(attempt->>'amount')::bigint,txn,repeat('b',64))
      OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>4
      OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>2
      OR (SELECT stock_quantity FROM public.products WHERE id=vp)<>0
      OR (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 1
      OR (SELECT available FROM public.checkout_available_stock(ARRAY[vp]) WHERE variant_id=vid) IS DISTINCT FROM 0
      OR public.get_checkout_test_receipt(customer,paid_key,ref) IS DISTINCT FROM receipt
      THEN RAISE EXCEPTION 'FAIL: duplicate deduction or changed receipt at stage %',stage; END IF;
  END LOOP;
  SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY id) FROM public.orders o WHERE id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'items',(SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM public.order_items i WHERE order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=ANY(ARRAY[cancelled_id,paid_id,rival_id,rejected_id])),
    'cart',(SELECT to_jsonb(cs) FROM public.customer_shopping cs WHERE user_id=customer),
    'jobs',(SELECT jsonb_agg(to_jsonb(e)) FROM public.checkout_test_receipt_emails e WHERE order_id=paid_id)) INTO after_snapshot;
  IF snapshot IS DISTINCT FROM after_snapshot
    OR (SELECT status FROM public.orders WHERE id=cancelled_id) IS DISTINCT FROM 'cancelled'
    OR (SELECT status FROM public.orders WHERE id=paid_id) IS DISTINCT FROM 'delivered'
    OR (SELECT status FROM public.orders WHERE id=rival_id) IS DISTINCT FROM 'pending_payment'
    OR (SELECT count(*) FROM public.payment_webhook_events WHERE provider_reference=ref)<>1
    OR (SELECT count(*) FROM novamart_admin.order_status_history WHERE order_id=paid_id)<>3
    OR (SELECT count(*) FROM novamart_admin.audit_log WHERE event LIKE 'order_status_changed:'||paid_id::text||':%')<>3
    THEN RAISE EXCEPTION 'FAIL: payment, inventory, cart, audit or final records changed'; END IF;
  PERFORM set_config('request.jwt.claim.sub',customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated')::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  ctx:=public.get_customer_order_detail(paid_ref);
  IF ctx->>'status' IS DISTINCT FROM 'delivered' OR ctx->'tracking'->'shipment'->>'trackingReference' IS DISTINCT FROM code
    OR ctx->'tracking'->'events'->>'deliveredAt' IS NULL OR ctx->'receipt'->>'orderNumber' IS DISTINCT FROM paid_ref
    OR public.get_customer_order_detail(cancelled_ref)->>'status' IS DISTINCT FROM 'cancelled'
    OR public.get_customer_order_detail(rival_ref) IS NOT NULL
    THEN RAISE EXCEPTION 'FAIL: customer tracking, receipt or isolation'; END IF;
  EXECUTE 'RESET ROLE';
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 8.5 cancellation, fresh checkout, mixed stock, competing holds, payment replay, cart, receipts and delivery; fixtures rolled back' AS result;
