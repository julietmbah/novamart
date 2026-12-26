-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY. Stop NovaMart/ngrok. Requires verified super admin and ordinary customer.
-- All fixtures, including test payment verification and staff role substitutions, roll back.
BEGIN;
DO $test$
DECLARE
 staff uuid; customer uuid; cat uuid; pid uuid; sm public.shipping_methods%ROWTYPE;
 marker text:='nm-phase83-'||replace(gen_random_uuid()::text,'-','');
 code text; second_code text; existing_code text:='DEMO-'||upper(replace(gen_random_uuid()::text,'-','')); retired_code text;
 shipping jsonb; details jsonb; items jsonb; ref text; unpaid_ref text; payment jsonb; txn text;
 ids uuid[]:='{}'; keys uuid[]:='{}'; versions timestamptz[]:='{}'; k uuid; oid uuid;
 first_order uuid; second_order uuid; unpaid uuid; legacy uuid; existing_order uuid; ctx jsonb; listing jsonb;
 today date:=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date; version timestamptz;
 before_snapshot jsonb; after_snapshot jsonb; stock_before integer;
 denied boolean; ok boolean; role_name text; i integer; j integer; fn text; tbl text;
BEGIN
 SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
 WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
 IF staff IS NULL OR customer IS NULL THEN RAISE EXCEPTION 'Requires active verified super admin and ordinary verified customer'; END IF;
 FOREACH fn IN ARRAY ARRAY['public.admin_get_order_fulfilment(uuid)','public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,date)','public.admin_list_order_fulfilment(text,text,text,integer,integer)'] LOOP
   IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('service_role',fn,'EXECUTE') OR NOT has_function_privilege('authenticated',fn,'EXECUTE') THEN RAISE EXCEPTION 'FAIL: function grants %',fn; END IF;
 END LOOP;
 IF to_regprocedure('public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,text,date)') IS NOT NULL THEN RAISE EXCEPTION 'FAIL: old manual-input RPC exists'; END IF;
 FOREACH tbl IN ARRAY ARRAY['novamart_admin.order_fulfilment','novamart_admin.order_fulfilment_history'] LOOP
   IF has_table_privilege('anon',tbl,'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated',tbl,'SELECT,INSERT,UPDATE,DELETE')
   OR has_table_privilege('service_role',tbl,'SELECT,INSERT,UPDATE,DELETE') OR NOT (SELECT relrowsecurity FROM pg_class pc WHERE pc.oid=tbl::regclass)
   THEN RAISE EXCEPTION 'FAIL: private RLS/grants %',tbl; END IF;
 END LOOP;
 INSERT INTO public.categories(name,slug) VALUES('Phase 8.3 Fixture',marker) RETURNING id INTO cat;
 INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
 VALUES(cat,'Phase 8.3 Test Item',marker,upper(marker),'Temporary rollback-only fixture',100000,20,'active') RETURNING id INTO pid;
 INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
 VALUES(marker,'Temporary test delivery',10000,'Lagos',1,2,true) RETURNING * INTO sm;
 shipping:=jsonb_build_object('id',sm.id,'code',sm.code,'name',sm.name,'description',sm.description,'fee_kobo',sm.fee_kobo,
 'currency',sm.currency,'destination_state',sm.destination_state,'min_delivery_days',sm.min_delivery_days,'max_delivery_days',sm.max_delivery_days);
 details:=jsonb_build_object('email',marker||'@example.invalid','name','Phase 8.3 Fixture','phone','08000000000','address1','Fixture Street','address2','','city','Ikeja','state','Lagos','postal','');
 items:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',2,'expectedPrice',100000));
 FOR i IN 1..5 LOOP
   k:=gen_random_uuid(); PERFORM public.create_checkout_order(NULL,k,repeat(i::text,64),details,shipping,items);
   SELECT id,order_reference INTO STRICT oid,ref FROM public.orders WHERE checkout_key=k;
   IF i<=2 OR i=5 THEN
     payment:=public.begin_checkout_test_payment(NULL,k,ref);
     IF payment->>'created'<>'true' THEN RAISE EXCEPTION 'FAIL: payment initialization'; END IF;
     LOOP txn:=((random()*9000000000000000)::bigint+1000000000000000)::text;
       EXIT WHEN NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=txn); END LOOP;
     IF NOT public.record_verified_test_payment(NULL,k,payment->>'reference',210000,txn) THEN RAISE EXCEPTION 'FAIL: payment verification'; END IF;
   END IF;
   ids:=array_append(ids,oid);keys:=array_append(keys,k);
 END LOOP;
 first_order:=ids[1];second_order:=ids[2];unpaid:=ids[3];legacy:=ids[4];existing_order:=ids[5];
 UPDATE public.orders SET status='confirmed',payment_status='paid',paid_at=now() WHERE id=legacy;
 UPDATE public.orders SET user_id=customer WHERE id=unpaid;
 SELECT order_reference INTO unpaid_ref FROM public.orders WHERE id=unpaid;
 FOR i IN 1..5 LOOP SELECT updated_at INTO version FROM public.orders WHERE id=ids[i];versions:=array_append(versions,version); END LOOP;
 SELECT stock_quantity INTO stock_before FROM public.products WHERE id=pid;
 IF stock_before<>14 THEN RAISE EXCEPTION 'FAIL: initial inventory'; END IF;
 SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY id) FROM public.orders o WHERE id=ANY(ids)),
 'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY id) FROM public.order_items li WHERE order_id=ANY(ids)),
 'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ids)),
 'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids))) INTO before_snapshot;
 -- Simulate a shipment carried over from 8.3 with an older manually changed reference.
 retired_code:='OLD-'||upper(replace(gen_random_uuid()::text,'-',''));
 INSERT INTO novamart_admin.order_fulfilment(order_id,provider,tracking_reference,estimated_delivery,revision,updated_at)
 VALUES(existing_order,'courier_demo',existing_code,today+2,2,clock_timestamp());
 INSERT INTO novamart_admin.order_fulfilment_history(order_id,revision,actor_id,actor_role,provider,tracking_reference,estimated_delivery,created_at)
 SELECT existing_order,1,staff,'super_admin','courier_demo',retired_code,today+1,updated_at-interval '1 minute'
 FROM novamart_admin.order_fulfilment WHERE order_id=existing_order;
 INSERT INTO novamart_admin.order_fulfilment_history(order_id,revision,actor_id,actor_role,provider,tracking_reference,estimated_delivery,created_at)
 SELECT existing_order,2,staff,'super_admin','courier_demo',existing_code,today+2,updated_at
 FROM novamart_admin.order_fulfilment WHERE order_id=existing_order;
 -- Ordinary customer cannot read even their own fulfilment via staff RPC or write to anyone.
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM set_config('request.jwt.claim.sub',customer::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
 denied:=false; BEGIN PERFORM public.admin_get_order_fulfilment(unpaid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer read'; END IF;
 denied:=false; BEGIN PERFORM public.admin_list_order_fulfilment('','all','all',1,10); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer list'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'courier_demo',today+2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer save'; END IF;
 EXECUTE 'RESET ROLE';
 -- Staff must possess the audited session, including direct RPC callers.
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM set_config('request.jwt.claim.sub',staff::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
 denied:=false; BEGIN PERFORM public.admin_get_order_fulfilment(first_order); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied OR NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: session guard'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);
 IF ctx->>'canEdit'<>'true' OR ctx->'shipment'<>'null'::jsonb OR jsonb_array_length(ctx->'history')<>0 OR public.admin_get_order_fulfilment(gen_random_uuid()) IS NOT NULL
 THEN RAISE EXCEPTION 'FAIL: initial read or missing order'; END IF;
 -- Unpaid, legacy/ineligible and malformed data cannot create records.
 FOR i IN 3..4 LOOP
   IF public.admin_get_order_fulfilment(ids[i])->>'canEdit'<>'false' THEN RAISE EXCEPTION 'FAIL: ineligible read control'; END IF;
   denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(ids[i],'confirmed',versions[i],0,'courier_demo',today+2);
   EXCEPTION WHEN invalid_parameter_value OR serialization_failure THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'FAIL: ineligible save %',i; END IF;
 END LOOP;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'real_courier',today+2); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: provider validation'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'courier_demo','invalid code',today+2); EXCEPTION WHEN undefined_function THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: manual tracking argument accepted'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'courier_demo',today+91); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: date validation'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1]-interval '1 microsecond',0,'courier_demo',today+2); EXCEPTION WHEN serialization_failure THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: stale order version'; END IF;
 IF NOT public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'courier_demo',today+2) THEN RAISE EXCEPTION 'FAIL: create shipment'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],0,'novamart_demo',today+3); EXCEPTION WHEN serialization_failure THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: stale shipment revision'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);code:=ctx->'shipment'->>'trackingReference';
 IF code IS NULL OR code !~ '^NM-TRK-[0-9A-F]{20}$' THEN RAISE EXCEPTION 'FAIL: generated tracking format'; END IF;
 IF NOT public.admin_save_order_fulfilment(second_order,'confirmed',versions[2],0,'courier_demo',today+2) THEN RAISE EXCEPTION 'FAIL: second shipment'; END IF;
 ctx:=public.admin_get_order_fulfilment(second_order);second_code:=ctx->'shipment'->>'trackingReference';
 IF second_code IS NULL OR second_code !~ '^NM-TRK-[0-9A-F]{20}$' OR second_code=code THEN RAISE EXCEPTION 'FAIL: distinct generated tracking'; END IF;
 IF NOT public.admin_save_order_fulfilment(existing_order,'confirmed',versions[5],2,'novamart_demo',today+3) THEN RAISE EXCEPTION 'FAIL: existing shipment edit'; END IF;
 ctx:=public.admin_get_order_fulfilment(existing_order);
 IF ctx->'shipment'->>'trackingReference' IS DISTINCT FROM existing_code OR ctx->'history'->0->>'trackingReference' IS DISTINCT FROM existing_code
   OR ctx->'history'->1->>'trackingReference' IS DISTINCT FROM existing_code OR ctx->'history'->2->>'trackingReference' IS DISTINCT FROM retired_code
 THEN RAISE EXCEPTION 'FAIL: existing or historical tracking changed'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],1,'courier_demo',today+2); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: no-op audit'; END IF;
 IF NOT public.admin_save_order_fulfilment(first_order,'confirmed',versions[1],1,'novamart_demo',today+3) THEN RAISE EXCEPTION 'FAIL: revision 2'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);
 IF ctx->'shipment'->>'revision'<>'2' OR ctx->'shipment'->>'provider'<>'novamart_demo' OR jsonb_array_length(ctx->'history')<>2
 OR ctx->'shipment'->>'trackingReference' IS DISTINCT FROM code OR ctx->'history'->0->>'trackingReference' IS DISTINCT FROM code
 OR ctx->'history'->1->>'trackingReference' IS DISTINCT FROM code OR ctx->'history'->1->>'provider'<>'courier_demo' OR ctx::text ~ '(actorId|actor_id|checkoutKey|checkout_key|provider_reference|provider_transaction_id)'
 THEN RAISE EXCEPTION 'FAIL: shipment history or privacy'; END IF;
 listing:=public.admin_list_order_fulfilment(lower(code),'confirmed','recorded',999,10);
 IF listing->>'total'<>'1' OR listing->>'page'<>'1' OR listing->'rows'->0->>'id'<>first_order::text
 OR listing->'rows'->0->>'trackingReference'<>code OR listing::text ~ '(contactEmail|recipientName|phone|address_line|checkout_key)'
 THEN RAISE EXCEPTION 'FAIL: tracking search, filtering, pagination or projection'; END IF;
 listing:=public.admin_list_order_fulfilment(lower(code),'all','missing',1,10);
 IF listing->>'total'<>'0' THEN RAISE EXCEPTION 'FAIL: untracked filter'; END IF;
 IF public.admin_list_order_fulfilment(unpaid_ref,'all','all',1,10)->>'total'<>'0' THEN RAISE EXCEPTION 'FAIL: unpaid queue inclusion'; END IF;
 denied:=false; BEGIN PERFORM public.admin_list_order_fulfilment('','pending_payment','all',1,10); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: invalid filters'; END IF;
 -- Use the original status RPC; its history supplies actual recorded dispatch/delivery.
 IF NOT public.admin_change_order_status(first_order,'confirmed',versions[1],'processing','preparing_order') THEN RAISE EXCEPTION 'FAIL: processing'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);
 version:=(ctx->'management'->'detail'->>'updatedAt')::timestamptz;
 IF NOT public.admin_change_order_status(first_order,'processing',version,'shipped','dispatch_recorded') THEN RAISE EXCEPTION 'FAIL: dispatch'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);
 version:=(ctx->'management'->'detail'->>'updatedAt')::timestamptz;
 IF NOT public.admin_save_order_fulfilment(first_order,'shipped',version,2,'collection_demo',today+1) THEN RAISE EXCEPTION 'FAIL: in-transit correction'; END IF;
 IF NOT public.admin_change_order_status(first_order,'shipped',version,'delivered','delivery_confirmed') THEN RAISE EXCEPTION 'FAIL: delivery'; END IF;
 ctx:=public.admin_get_order_fulfilment(first_order);
 IF ctx->>'canEdit'<>'false' OR ctx->'management'->'detail'->>'status'<>'delivered' OR ctx->'management'->'history'->0->>'to'<>'delivered'
 OR ctx->'shipment'->>'revision'<>'3' OR ctx->'shipment'->>'trackingReference' IS DISTINCT FROM code OR jsonb_array_length(ctx->'history')<>3 THEN RAISE EXCEPTION 'FAIL: terminal state'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(first_order,'shipped',version,3,'courier_demo',today+2); EXCEPTION WHEN invalid_parameter_value OR serialization_failure THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: delivered lock'; END IF;
 IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: logout'; END IF;
 denied:=false; BEGIN PERFORM public.admin_save_order_fulfilment(second_order,'confirmed',versions[2],1,'collection_demo',today+3); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: revoked session write'; END IF;
 EXECUTE 'RESET ROLE';
 -- Role matrix; write inside subtransaction so no additional shipment persists.
 FOR j IN 1..7 LOOP
   role_name:=(ARRAY['super_admin','store_admin','order_manager','customer_support','product_manager','finance_manager','analyst'])[j];
   INSERT INTO novamart_admin.members(user_id,role,active) VALUES(customer,role_name,true)
     ON CONFLICT(user_id) DO UPDATE SET role=excluded.role,active=true;
   EXECUTE 'SET LOCAL ROLE authenticated';
   PERFORM set_config('request.jwt.claim.sub',customer::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
   IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: role fixture'; END IF;
   denied:=false; BEGIN ctx:=public.admin_get_order_fulfilment(second_order); PERFORM public.admin_list_order_fulfilment('','all','all',1,10); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
   IF denied=(j<=4) OR (j<=4 AND ctx->>'canEdit' IS DISTINCT FROM (j<=3)::text) THEN RAISE EXCEPTION 'FAIL: read role %',role_name; END IF;
   ok:=false; BEGIN
     PERFORM public.admin_save_order_fulfilment(second_order,'confirmed',versions[2],1,'collection_demo',today+3);
     RAISE EXCEPTION 'rollback role save' USING ERRCODE='P8888';
   EXCEPTION WHEN SQLSTATE 'P8888' THEN ok:=true; WHEN insufficient_privilege THEN ok:=false; END;
   IF ok IS DISTINCT FROM (j<=3) THEN RAISE EXCEPTION 'FAIL: write role %',role_name; END IF;
   EXECUTE 'RESET ROLE';
 END LOOP;
 -- Even a privileged accidental identifier update is blocked; unique index also remains.
 denied:=false; BEGIN UPDATE novamart_admin.order_fulfilment SET tracking_reference=second_code WHERE order_id=first_order; EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: immutable tracking trigger'; END IF;
 denied:=false; BEGIN INSERT INTO novamart_admin.order_fulfilment(order_id,provider,tracking_reference,estimated_delivery,revision,updated_at)
 VALUES(unpaid,'courier_demo',code,today+2,1,clock_timestamp()); EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: database tracking uniqueness'; END IF;
 IF (SELECT tracking_reference FROM novamart_admin.order_fulfilment WHERE order_id=first_order) IS DISTINCT FROM code THEN RAISE EXCEPTION 'FAIL: changed tracking after rejected mutation'; END IF;
 -- Only intended metadata/audit and state changes; no payment, order snapshot, stock or reservation change.
 SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY id) FROM public.orders o WHERE id=ANY(ids)),
 'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY id) FROM public.order_items li WHERE order_id=ANY(ids)),
 'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payments p WHERE order_id=ANY(ids)),
 'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids))) INTO after_snapshot;
 IF after_snapshot IS DISTINCT FROM before_snapshot OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>stock_before
 OR (SELECT count(*) FROM novamart_admin.order_fulfilment WHERE order_id=ANY(ids))<>3
 OR (SELECT count(*) FROM novamart_admin.order_fulfilment_history WHERE order_id=first_order)<>3
 OR (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=staff AND event LIKE 'order_fulfilment_saved:'||first_order::text||':%')<>3
 THEN RAISE EXCEPTION 'FAIL: immutable payment/order/stock or audit'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 8.3.1 automatic immutable tracking, legacy references, uniqueness, fulfilment, role/session guards, stale writes, audit, checkout and stock isolation; fixtures rolled back' AS result;
