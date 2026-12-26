-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY. Stop NovaMart and ngrok. Requires two verified customers and an active verified super administrator.
-- Temporary orders use synthetic test payments; everything is rolled back.
BEGIN;
DO $test$
DECLARE
 staff uuid; owner_id uuid; other_id uuid; sess uuid:=gen_random_uuid();
 cat uuid; pid uuid; sm public.shipping_methods%ROWTYPE;
 marker text:='nm-phase84-'||replace(gen_random_uuid()::text,'-','');
 shipping jsonb; details jsonb; items jsonb; payment jsonb; txn text; k uuid; oid uuid; ref text;
 ids uuid[]:='{}'; refs text[]:='{}'; i integer; version timestamptz;
 today date:=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date;
 d jsonb; q jsonb; code text; other_code text; guest_code text;
 legacy_code text:='DEMO-'||upper(replace(gen_random_uuid()::text,'-',''));
 exact_tracking jsonb; before_read jsonb; after_read jsonb; denied boolean; fn text; tbl text; outcome text;
BEGIN
 SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
 WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 SELECT u.id INTO owner_id FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY u.id LIMIT 1;
 SELECT u.id INTO other_id FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL AND u.id<>owner_id
 AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY u.id LIMIT 1;
 IF staff IS NULL OR owner_id IS NULL OR other_id IS NULL THEN
  RAISE EXCEPTION 'This test needs two verified customer accounts and an active verified super administrator.';
 END IF;
 FOREACH fn IN ARRAY ARRAY['public.get_customer_order_detail(text)','public.list_customer_orders(text,text,integer,integer)'] LOOP
  IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('service_role',fn,'EXECUTE') OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: customer read grants %',fn; END IF;
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['novamart_admin.order_fulfilment','novamart_admin.order_fulfilment_history','novamart_admin.order_status_history'] LOOP
  IF has_table_privilege('anon',tbl,'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated',tbl,'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('service_role',tbl,'SELECT,INSERT,UPDATE,DELETE') OR NOT (SELECT pc.relrowsecurity FROM pg_class pc WHERE pc.oid=tbl::regclass)
  THEN RAISE EXCEPTION 'FAIL: private shipment and status tables %',tbl; END IF;
 END LOOP;
 INSERT INTO public.categories(name,slug) VALUES('Phase 8.4 Fixture',marker) RETURNING id INTO cat;
 INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
 VALUES(cat,'Phase 8.4 Test Item',marker,upper(marker),'Temporary rollback-only fixture',100000,20,'active') RETURNING id INTO pid;
 INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
 VALUES(marker,'Temporary test delivery',10000,'Lagos',1,2,true) RETURNING * INTO sm;
 shipping:=jsonb_build_object('id',sm.id,'code',sm.code,'name',sm.name,'description',sm.description,'fee_kobo',sm.fee_kobo,
 'currency',sm.currency,'destination_state',sm.destination_state,'min_delivery_days',sm.min_delivery_days,'max_delivery_days',sm.max_delivery_days);
 details:=jsonb_build_object('email',marker||'@example.invalid','name','Phase 8.4 Fixture','phone','08000000000','address1','Fixture Street','address2','','city','Ikeja','state','Lagos','postal','');
 items:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',1,'expectedPrice',100000));
 -- 1 owned progression; 2 other account; 3 guest; 4 unpaid/cancelled; 5 older delivered; 6 paid without details.
 FOR i IN 1..6 LOOP
  k:=gen_random_uuid(); PERFORM public.create_checkout_order(NULL,k,repeat(i::text,64),details,shipping,items);
  SELECT id,order_reference INTO STRICT oid,ref FROM public.orders WHERE checkout_key=k;
  IF i<>4 THEN
   payment:=public.begin_checkout_test_payment(NULL,k,ref);
   LOOP txn:=((random()*9000000000000000)::bigint+1000000000000000)::text;
    EXIT WHEN NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=txn); END LOOP;
   IF payment->>'created'<>'true' OR NOT public.record_verified_test_payment(NULL,k,payment->>'reference',110000,txn)
   THEN RAISE EXCEPTION 'FAIL: payment fixture'; END IF;
  END IF;
  ids:=array_append(ids,oid);refs:=array_append(refs,ref);
 END LOOP;
 UPDATE public.orders SET user_id=owner_id WHERE id IN (ids[1],ids[4],ids[5],ids[6]);
 UPDATE public.orders SET user_id=other_id WHERE id=ids[2];
 -- Emulate an older shipment with a manually assigned code, but no historical status timestamps.
 UPDATE public.orders SET status='delivered' WHERE id=ids[5];
 INSERT INTO novamart_admin.order_fulfilment(order_id,provider,tracking_reference,estimated_delivery,revision,updated_at)
 VALUES(ids[5],'courier_demo',legacy_code,today-2,1,clock_timestamp());
 INSERT INTO novamart_admin.order_fulfilment_history(order_id,revision,actor_id,actor_role,provider,tracking_reference,estimated_delivery,created_at)
 VALUES(ids[5],1,staff,'super_admin','courier_demo',legacy_code,today-2,clock_timestamp());
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 d:=public.get_customer_order_detail(refs[1]);
 IF d->>'status' IS DISTINCT FROM 'confirmed' OR d->'tracking'->'shipment' IS DISTINCT FROM 'null'::jsonb
  OR d->'tracking'->'events' IS DISTINCT FROM '{"processingAt":null,"shippedAt":null,"deliveredAt":null,"cancelledAt":null}'::jsonb
  OR d->'receipt'->>'orderNumber' IS DISTINCT FROM refs[1] THEN RAISE EXCEPTION 'FAIL: initial paid and receipt'; END IF;
 d:=public.get_customer_order_detail(refs[4]);
 IF d->>'status' IS DISTINCT FROM 'unpaid' OR d->'tracking'->'shipment' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'FAIL: unpaid tracking'; END IF;
 denied:=false;
 BEGIN PERFORM public.admin_get_order_fulfilment(ids[1]); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: owner gained staff access'; END IF;
 EXECUTE 'RESET ROLE';
 -- Actual admin session saves three shipments and updates the owned shipment's estimate.
 PERFORM set_config('request.jwt.claim.sub',staff::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',sess)::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: staff session'; END IF;
 denied:=false; BEGIN PERFORM public.get_customer_order_detail(refs[1]); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: staff accessed customer detail'; END IF;
 denied:=false; BEGIN PERFORM public.list_customer_orders('','all',1,8); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: staff accessed customer list'; END IF;
 EXECUTE 'RESET ROLE';
 FOR i IN 1..3 LOOP
  SELECT updated_at INTO version FROM public.orders WHERE id=ids[i];
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_save_order_fulfilment(ids[i],'confirmed',version,0,'courier_demo',today+2) THEN RAISE EXCEPTION 'FAIL: shipment creation'; END IF;
  EXECUTE 'RESET ROLE';
 END LOOP;
 SELECT tracking_reference INTO STRICT code FROM novamart_admin.order_fulfilment WHERE order_id=ids[1];
 SELECT tracking_reference INTO STRICT other_code FROM novamart_admin.order_fulfilment WHERE order_id=ids[2];
 SELECT tracking_reference INTO STRICT guest_code FROM novamart_admin.order_fulfilment WHERE order_id=ids[3];
 SELECT updated_at INTO version FROM public.orders WHERE id=ids[1];
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_save_order_fulfilment(ids[1],'confirmed',version,1,'novamart_demo',today+4) THEN RAISE EXCEPTION 'FAIL: shipment edit'; END IF;
 IF NOT public.admin_change_order_status(ids[1],'confirmed',version,'processing','preparing_order') THEN RAISE EXCEPTION 'FAIL: processing'; END IF;
 EXECUTE 'RESET ROLE';
 -- Customer immediately sees current shipment and actual preparation timestamp.
 SELECT jsonb_build_object('shipment',jsonb_build_object('provider','novamart_demo','trackingReference',code,'estimatedDelivery',today+4),
 'events',jsonb_build_object('processingAt',h.created_at,'shippedAt',NULL,'deliveredAt',NULL,'cancelledAt',NULL))
 INTO exact_tracking FROM novamart_admin.order_status_history h WHERE h.order_id=ids[1] AND h.new_status='processing';
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 d:=public.get_customer_order_detail(refs[1]);
 IF d->>'status' IS DISTINCT FROM 'processing' OR d->'tracking' IS DISTINCT FROM exact_tracking
 THEN RAISE EXCEPTION 'FAIL: current shipment, estimate or exact processing timestamp'; END IF;
 q:=public.list_customer_orders(lower(code),'processing',1,8);
 IF q->>'total' IS DISTINCT FROM '1' OR q->'orders'->0->>'orderNumber' IS DISTINCT FROM refs[1] THEN RAISE EXCEPTION 'FAIL: tracking search'; END IF;
 EXECUTE 'RESET ROLE';
 -- Advance shipment using actual status controls. No invented dates.
 PERFORM set_config('request.jwt.claim.sub',staff::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',sess)::text,true);
 SELECT updated_at INTO version FROM public.orders WHERE id=ids[1];
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_change_order_status(ids[1],'processing',version,'shipped','dispatch_recorded') THEN RAISE EXCEPTION 'FAIL: shipped'; END IF;
 EXECUTE 'RESET ROLE';
 -- Check shipped state before recording completion.
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 d:=public.get_customer_order_detail(refs[1]);
 IF d->>'status' IS DISTINCT FROM 'shipped' OR d->'tracking'->'events'->>'shippedAt' IS NULL OR d->'tracking'->'events'->'deliveredAt' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'FAIL: shipped vs future delivery'; END IF;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',staff::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',sess)::text,true);
 SELECT updated_at INTO version FROM public.orders WHERE id=ids[1];
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_change_order_status(ids[1],'shipped',version,'delivered','delivery_confirmed') THEN RAISE EXCEPTION 'FAIL: delivered'; END IF;
 EXECUTE 'RESET ROLE';
 SELECT updated_at INTO version FROM public.orders WHERE id=ids[4];
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_change_order_status(ids[4],'pending_payment',version,'cancelled','checkout_abandoned') THEN RAISE EXCEPTION 'FAIL: cancellation'; END IF;
 EXECUTE 'RESET ROLE';
 SELECT jsonb_build_object('shipment',jsonb_build_object('provider','novamart_demo','trackingReference',code,'estimatedDelivery',today+4),
 'events',jsonb_build_object('processingAt',min(created_at) FILTER(WHERE new_status='processing'),
 'shippedAt',min(created_at) FILTER(WHERE new_status='shipped'),'deliveredAt',min(created_at) FILTER(WHERE new_status='delivered'),'cancelledAt',NULL))
 INTO exact_tracking FROM novamart_admin.order_status_history WHERE order_id=ids[1];
 -- Repeated customer reads must not change records, tracking, audit, payment or stock.
 SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.orders o WHERE id=ANY(ids)),
 'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY id) FROM public.order_items li WHERE order_id=ANY(ids)),
 'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ids)),
 'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids)),
 'product',(SELECT to_jsonb(p) FROM public.products p WHERE id=pid),
 'shipments',(SELECT jsonb_agg(to_jsonb(f) ORDER BY order_id) FROM novamart_admin.order_fulfilment f WHERE order_id=ANY(ids)),
 'shipmentHistory',(SELECT jsonb_agg(to_jsonb(f) ORDER BY order_id,revision) FROM novamart_admin.order_fulfilment_history f WHERE order_id=ANY(ids)),
 'statusHistory',(SELECT jsonb_agg(to_jsonb(h) ORDER BY id) FROM novamart_admin.order_status_history h WHERE order_id=ANY(ids)),
 'audit',(SELECT count(*) FROM novamart_admin.audit_log)) INTO before_read;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 d:=public.get_customer_order_detail(refs[1]);
 IF d->>'status' IS DISTINCT FROM 'delivered' OR d->'tracking' IS DISTINCT FROM exact_tracking OR d->'receipt'->>'orderNumber' IS DISTINCT FROM refs[1]
 OR (d->>'totalKobo')::bigint IS DISTINCT FROM 110000 THEN RAISE EXCEPTION 'FAIL: delivered projection, receipt, or private information'; END IF;
 d:=public.get_customer_order_detail(refs[4]);
 IF d->>'status' IS DISTINCT FROM 'cancelled' OR d->'tracking'->'events'->>'cancelledAt' IS NULL OR d->'tracking'->'shipment' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'FAIL: cancellation timeline'; END IF;
 d:=public.get_customer_order_detail(refs[5]);
 IF d->>'status' IS DISTINCT FROM 'delivered' OR d->'tracking'->'shipment'->>'trackingReference' IS DISTINCT FROM legacy_code OR d->'tracking'->'events'->'deliveredAt' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'FAIL: old reference or invented date'; END IF;
 d:=public.get_customer_order_detail(refs[6]);
 IF d->>'status' IS DISTINCT FROM 'confirmed' OR d->'tracking'->'shipment' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'FAIL: paid without shipment'; END IF;
 IF public.get_customer_order_detail(refs[2]) IS NOT NULL OR public.get_customer_order_detail(refs[3]) IS NOT NULL
 OR public.get_customer_order_detail(code) IS NOT NULL OR public.get_customer_order_detail('NM-'||repeat('0',32)) IS NOT NULL
 THEN RAISE EXCEPTION 'FAIL: guest, cross-account or reference enumeration'; END IF;
 IF public.list_customer_orders(other_code,'all',1,8)->>'total' IS DISTINCT FROM '0'
 OR public.list_customer_orders(guest_code,'all',1,8)->>'total' IS DISTINCT FROM '0'
 OR public.list_customer_orders(code,'confirmed',1,8)->>'total' IS DISTINCT FROM '0'
 OR public.list_customer_orders(code,'delivered',1,8)->>'total' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'FAIL: tracking filter ownership/state'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(ids[6],'confirmed',clock_timestamp(),0,'courier_demo',today+2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer mutation'; END IF;
 PERFORM set_config('request.jwt.claim.sub',other_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',other_id,'role','authenticated')::text,true);
 IF public.get_customer_order_detail(refs[1]) IS NOT NULL OR public.list_customer_orders(code,'all',1,8)->>'total' IS DISTINCT FROM '0'
 OR public.get_customer_order_detail(refs[2])->'tracking'->'shipment'->>'trackingReference' IS DISTINCT FROM other_code
 THEN RAISE EXCEPTION 'FAIL: switched customer isolation'; END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
 denied:=false; BEGIN PERFORM public.get_customer_order_detail(refs[1]); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: missing customer identity'; END IF;
 EXECUTE 'RESET ROLE';
 SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.orders o WHERE id=ANY(ids)),
 'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY id) FROM public.order_items li WHERE order_id=ANY(ids)),
 'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ids)),
 'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids)),
 'product',(SELECT to_jsonb(p) FROM public.products p WHERE id=pid),
 'shipments',(SELECT jsonb_agg(to_jsonb(f) ORDER BY order_id) FROM novamart_admin.order_fulfilment f WHERE order_id=ANY(ids)),
 'shipmentHistory',(SELECT jsonb_agg(to_jsonb(f) ORDER BY order_id,revision) FROM novamart_admin.order_fulfilment_history f WHERE order_id=ANY(ids)),
 'statusHistory',(SELECT jsonb_agg(to_jsonb(h) ORDER BY id) FROM novamart_admin.order_status_history h WHERE order_id=ANY(ids)),
 'audit',(SELECT count(*) FROM novamart_admin.audit_log)) INTO after_read;
 IF after_read IS DISTINCT FROM before_read THEN RAISE EXCEPTION 'FAIL: customer reads changed existing data'; END IF;
 -- Historical/inconsistent or refund/review outcomes must not advertise a continuing delivery.
 -- These direct changes apply only to this temporary fixture, not the application workflow.
 FOREACH outcome IN ARRAY ARRAY['review_required','refunded','partially_refunded'] LOOP
   UPDATE public.orders SET payment_status=outcome WHERE id=ids[2];
   PERFORM set_config('request.jwt.claim.sub',other_id::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',other_id,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   d:=public.get_customer_order_detail(refs[2]);
   IF d->>'status' IS DISTINCT FROM outcome OR d->'tracking'->'shipment' IS DISTINCT FROM 'null'::jsonb
   OR d->'tracking'->'events' IS DISTINCT FROM '{"processingAt":null,"shippedAt":null,"deliveredAt":null,"cancelledAt":null}'::jsonb
   OR public.list_customer_orders(other_code,'all',1,8)->>'total' IS DISTINCT FROM '0'
   THEN RAISE EXCEPTION 'FAIL: shipment surfaced during %',outcome; END IF;
   EXECUTE 'RESET ROLE';
 END LOOP;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 8.4 customer tracking, recorded timeline, reference search, account isolation, legacy orders, receipts and read-only stock/payment protection; fixtures rolled back' AS result;
