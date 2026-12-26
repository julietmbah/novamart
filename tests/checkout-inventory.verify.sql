-- Run only in the development Supabase SQL editor, app and ngrok stopped.
-- Creates isolated products/orders; every change is rolled back. No Paystack calls.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $test$
DECLARE
  cat uuid; pid uuid; vp uuid; vid uuid; user_a uuid; s public.shipping_methods%ROWTYPE;
  suffix text:=replace(gen_random_uuid()::text,'-','');
  details jsonb:='{"email":"inventory-test@example.com","name":"Test Customer","phone":"08012345678","address1":"10 Test Street","address2":"","city":"Ikeja","state":"Lagos","postal":""}'::jsonb;
  shipping jsonb; base_line jsonb; variant_line jsonb; cart_line jsonb;
  ka uuid:=gen_random_uuid(); kb uuid:=gen_random_uuid(); kc uuid:=gen_random_uuid(); kd uuid:=gen_random_uuid(); ke uuid:=gen_random_uuid(); kh uuid:=gen_random_uuid();
  a jsonb; b jsonb; c jsonb; d jsonb; e jsonb; h jsonb; pa jsonb; pb jsonb; pc jsonb; pd jsonb; pe jsonb; ra text; rb text; rc text; rd text; re text; rh text;
  oa uuid; ob uuid; oc uuid; oh uuid; denied boolean:=false;
  txa text:='81'||lpad((random()*1e15)::bigint::text,16,'0');
  txb text:='82'||lpad((random()*1e15)::bigint::text,16,'0');
  txc text:='83'||lpad((random()*1e15)::bigint::text,16,'0');
  txd text:='84'||lpad((random()*1e15)::bigint::text,16,'0');
  txe text:='85'||lpad((random()*1e15)::bigint::text,16,'0');
  txh text:='86'||lpad((random()*1e15)::bigint::text,16,'0');
BEGIN
  IF has_function_privilege('anon','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE') OR has_function_privilege('authenticated','public.expire_checkout_test_reservations()','EXECUTE') OR NOT has_function_privilege('service_role','public.begin_checkout_test_payment(uuid,uuid,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.record_verified_test_payment(uuid,uuid,text,bigint,text)','EXECUTE') OR NOT has_function_privilege('anon','public.checkout_available_stock(uuid[])','EXECUTE') THEN RAISE EXCEPTION 'FAIL: permissions'; END IF;
  SELECT id INTO user_a FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY id LIMIT 1;
  IF user_a IS NULL THEN RAISE EXCEPTION 'One verified test account is required.'; END IF;
  INSERT INTO public.categories(name,slug) VALUES('Inventory Test','inventory-test-'||suffix) RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status) VALUES(cat,'Test base','base-'||suffix,'B-'||suffix,'Temporary fixture',100000,5,'active') RETURNING id INTO pid;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status,has_variants) VALUES(cat,'Test variants','variant-'||suffix,'P-'||suffix,'Temporary fixture',100000,0,'active',true) RETURNING id INTO vp;
  INSERT INTO public.product_variants(product_id,sku,options,price,stock_quantity) VALUES(vp,'V-'||suffix,'{"size":"M"}',120000,3) RETURNING id INTO vid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active) VALUES('test-'||suffix,'Temporary test shipping',10000,'Lagos',1,2,true) RETURNING * INTO s;
  shipping:=jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'description',s.description,'fee_kobo',s.fee_kobo,'currency',s.currency,'destination_state',s.destination_state,'min_delivery_days',s.min_delivery_days,'max_delivery_days',s.max_delivery_days);
  base_line:=jsonb_build_object('productId',pid,'variantId',NULL,'quantity',3,'expectedPrice',100000);
  variant_line:=jsonb_build_object('productId',vp,'variantId',vid,'quantity',1,'expectedPrice',120000);
  a:=public.create_checkout_order(NULL,ka,repeat('a',64),details,shipping,jsonb_build_array(base_line));
  b:=public.create_checkout_order(NULL,kb,repeat('b',64),details,shipping,jsonb_build_array(base_line));
  SELECT id INTO oa FROM public.orders WHERE checkout_key=ka;
  SELECT id INTO ob FROM public.orders WHERE checkout_key=kb;
  EXECUTE 'SET LOCAL ROLE service_role';
  pa:=public.begin_checkout_test_payment(NULL,ka,a->>'orderNumber');
  IF pa->>'created'<>'true' THEN RAISE EXCEPTION 'FAIL: first payment'; END IF;
  IF (public.begin_checkout_test_payment(NULL,ka,a->>'orderNumber')->>'created')<>'false' THEN RAISE EXCEPTION 'FAIL: payment retry'; END IF;
  ra:=pa->>'reference';
  EXECUTE 'RESET ROLE';
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>5 OR (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 2 OR (SELECT count(*) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=oa AND r.status='held')<>1 THEN RAISE EXCEPTION 'FAIL: reservation and availability'; END IF;
  BEGIN PERFORM public.begin_checkout_test_payment(NULL,kb,b->>'orderNumber'); EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='STOCK_UNAVAILABLE'; END;
  IF NOT denied OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=ob) THEN RAISE EXCEPTION 'FAIL: oversell'; END IF;
  -- Simulate expiry without waiting. Expired holds must cease reducing availability even before sweep.
  UPDATE public.inventory_reservations r SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute' FROM public.order_items i WHERE i.id=r.order_item_id AND i.order_id=oa;
  IF (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'FAIL: logical expiry'; END IF;
  PERFORM public.expire_checkout_test_reservations();
  pb:=public.begin_checkout_test_payment(NULL,kb,b->>'orderNumber');rb:=pb->>'reference';
  -- Late A cannot consume B's reservation. Keep successful payment under review.
  IF NOT public.process_checkout_test_webhook(ra,(pa->>'amount')::bigint,txa,repeat('a',64)) THEN RAISE EXCEPTION 'FAIL: late payment recording'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=oa AND payment_status='review_required' AND inventory_finalized_at IS NULL) OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>5 THEN RAISE EXCEPTION 'FAIL: late payment consumed protected stock'; END IF;
  IF public.record_verified_test_payment(NULL,kb,rb,(pb->>'amount')::bigint+1,txb) THEN RAISE EXCEPTION 'FAIL: wrong amount'; END IF;
  IF NOT public.process_checkout_test_webhook(rb,(pb->>'amount')::bigint,txb,repeat('b',64)) THEN RAISE EXCEPTION 'FAIL: webhook'; END IF;
  IF NOT public.process_checkout_test_webhook(rb,(pb->>'amount')::bigint,txb,repeat('c',64)) THEN RAISE EXCEPTION 'FAIL: replay'; END IF;
  IF NOT public.record_verified_test_payment(NULL,kb,rb,(pb->>'amount')::bigint,txb) THEN RAISE EXCEPTION 'FAIL: callback after webhook'; END IF;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>2 OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=ob AND status='confirmed' AND payment_status='paid' AND inventory_finalized_at IS NOT NULL) OR (SELECT count(*) FROM public.payment_webhook_events WHERE provider_reference=rb)<>1 OR NOT EXISTS(SELECT 1 FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=ob AND r.status='consumed') THEN RAISE EXCEPTION 'FAIL: finalization or double deduction'; END IF;
  -- Multi-line expired order with enough stock may still finalize safely, including variants.
  c:=public.create_checkout_order(NULL,kc,repeat('c',64),details,shipping,jsonb_build_array(base_line||'{"quantity":1}'::jsonb,variant_line));
  SELECT id INTO oc FROM public.orders WHERE checkout_key=kc;
  pc:=public.begin_checkout_test_payment(NULL,kc,c->>'orderNumber');rc:=pc->>'reference';
  UPDATE public.inventory_reservations r SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute' FROM public.order_items i WHERE i.id=r.order_item_id AND i.order_id=oc;
  IF NOT public.record_verified_test_payment(NULL,kc,rc,(pc->>'amount')::bigint,txc) THEN RAISE EXCEPTION 'FAIL: late payment'; END IF;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>1 OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>2 THEN RAISE EXCEPTION 'FAIL: late stock reacquisition or variant deduction'; END IF;
  -- A changed account cart must survive payment; an unchanged one clears exactly once.
  cart_line:=jsonb_build_array(variant_line-'expectedPrice');
  INSERT INTO public.customer_shopping AS cs(user_id,items) VALUES(user_a,cart_line) ON CONFLICT(user_id) DO UPDATE SET items=EXCLUDED.items,revision=cs.revision+1;
  d:=public.create_checkout_order(user_a,kd,repeat('d',64),details,shipping,jsonb_build_array(variant_line));
  pd:=public.begin_checkout_test_payment(user_a,kd,d->>'orderNumber');rd:=pd->>'reference';
  UPDATE public.customer_shopping SET items=jsonb_build_array((variant_line-'expectedPrice')||'{"quantity":2}'::jsonb),revision=revision+1 WHERE user_id=user_a;
  IF NOT public.record_verified_test_payment(user_a,kd,rd,(pd->>'amount')::bigint,txd) THEN RAISE EXCEPTION 'FAIL: account payment'; END IF;
  IF (SELECT items FROM public.customer_shopping WHERE user_id=user_a) IS DISTINCT FROM jsonb_build_array((variant_line-'expectedPrice')||'{"quantity":2}'::jsonb) THEN RAISE EXCEPTION 'FAIL: newer account cart'; END IF;
  UPDATE public.customer_shopping SET items=cart_line,revision=revision+1 WHERE user_id=user_a;
  e:=public.create_checkout_order(user_a,ke,repeat('e',64),details,shipping,jsonb_build_array(variant_line));
  pe:=public.begin_checkout_test_payment(user_a,ke,e->>'orderNumber');re:=pe->>'reference';
  IF NOT public.record_verified_test_payment(user_a,ke,re,(pe->>'amount')::bigint,txe) THEN RAISE EXCEPTION 'FAIL: account payment'; END IF;
  IF (SELECT items FROM public.customer_shopping WHERE user_id=user_a) IS DISTINCT FROM '[]'::jsonb OR (SELECT stock_quantity FROM public.product_variants WHERE id=vid)<>0 THEN RAISE EXCEPTION 'FAIL: account cart or last variant'; END IF;
  -- Historical payments remain review-only, without automatic stock deduction.
  h:=public.create_checkout_order(NULL,kh,repeat('f',64),details,shipping,jsonb_build_array(base_line||'{"quantity":1}'::jsonb));
  SELECT id INTO oh FROM public.orders WHERE checkout_key=kh;
  rh:='NMTEST-'||replace(gen_random_uuid()::text,'-','');
  INSERT INTO public.payments(order_id,provider_reference,amount_kobo,currency,environment,status) VALUES(oh,rh,(h->>'totalKobo')::bigint,'NGN','test','initialized');
  IF NOT public.record_verified_test_payment(NULL,kh,rh,(h->>'totalKobo')::bigint,txh) THEN RAISE EXCEPTION 'FAIL: historical payment'; END IF;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>1 OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=oh AND NOT inventory_managed AND payment_status='review_required') THEN RAISE EXCEPTION 'FAIL: historical payment changed stock'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 5.8 reservations, expiry, late payment, finalization, replay, variants, cart and history; changes rolled back' AS result;
