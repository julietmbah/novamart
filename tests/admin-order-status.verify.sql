-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT Supabase only. Stop app/tunnel. Entire script rolls back.
-- Needs one active verified super administrator and one ordinary verified customer.
BEGIN;
DO $test$
DECLARE
  staff uuid; customer uuid; cat uuid; pid uuid; sm public.shipping_methods%ROWTYPE;
  marker text:='nm-phase82-'||replace(gen_random_uuid()::text,'-','');
  shipping jsonb; details jsonb; items jsonb; ref text; payment jsonb; txn text;
  ids uuid[]:='{}'; keys uuid[]:='{}'; k uuid; oid uuid;
  paid uuid; unpaid uuid; attempted uuid; review uuid; legacy uuid; bad_stock uuid;
  ctx jsonb; current_version timestamptz; old_version timestamptz; current_status text;
  denied boolean; ok boolean; role_name text; should_read boolean; should_write boolean;
  snapshot_before jsonb; snapshot_after jsonb; stock_before integer; audit_count bigint;
  i integer; j integer; target_status text; target_reason text;
  write_fn text:='public.admin_change_order_status(uuid,text,timestamptz,text,text)';
  read_fn text:='public.admin_get_order_management(uuid)';
BEGIN
  SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.role='super_admin' AND m.active AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF staff IS NULL OR customer IS NULL THEN RAISE EXCEPTION 'Need active verified super administrator and verified ordinary customer'; END IF;

  IF has_function_privilege('anon',write_fn,'EXECUTE') OR has_function_privilege('service_role',write_fn,'EXECUTE')
    OR has_function_privilege('anon',read_fn,'EXECUTE') OR has_function_privilege('service_role',read_fn,'EXECUTE')
    OR NOT has_function_privilege('authenticated',write_fn,'EXECUTE') OR NOT has_function_privilege('authenticated',read_fn,'EXECUTE')
    OR has_table_privilege('authenticated','novamart_admin.order_status_history','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('service_role','novamart_admin.order_status_history','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon','novamart_admin.order_status_history','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.orders','INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.payments','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.inventory_reservations','SELECT,INSERT,UPDATE,DELETE')
    OR NOT (SELECT relrowsecurity FROM pg_class pc WHERE pc.oid='novamart_admin.order_status_history'::regclass)
  THEN RAISE EXCEPTION 'FAIL: function/table grants or RLS'; END IF;

  INSERT INTO public.categories(name,slug) VALUES('Phase 8.2 Status Fixture',marker) RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
    VALUES(cat,'Phase 8.2 Test Item',marker,upper(marker),'Temporary rollback-only fixture',100000,20,'active') RETURNING id INTO pid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
    VALUES(marker,'Temporary test delivery',10000,'Lagos',1,2,true) RETURNING * INTO sm;
  shipping:=jsonb_build_object('id',sm.id,'code',sm.code,'name',sm.name,'description',sm.description,'fee_kobo',sm.fee_kobo,
    'currency',sm.currency,'destination_state',sm.destination_state,'min_delivery_days',sm.min_delivery_days,'max_delivery_days',sm.max_delivery_days);
  details:=jsonb_build_object('email',marker||'@example.invalid','name','Phase 8.2 Fixture','phone','08000000000',
    'address1','10 Fixture Street','address2','','city','Ikeja','state','Lagos','postal','');
  items:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',2,'expectedPrice',100000));
  FOR i IN 1..6 LOOP
    k:=gen_random_uuid();
    PERFORM public.create_checkout_order(NULL,k,repeat(i::text,64),details,shipping,items);
    SELECT id INTO STRICT oid FROM public.orders WHERE checkout_key=k;
    ids:=array_append(ids,oid);keys:=array_append(keys,k);
  END LOOP;
  paid:=ids[1];unpaid:=ids[2];attempted:=ids[3];review:=ids[4];legacy:=ids[5];bad_stock:=ids[6];

  -- Use the actual checkout RPCs for paid and attempted orders. No real Paystack network calls.
  FOREACH i IN ARRAY ARRAY[1,3,6] LOOP
    SELECT order_reference INTO ref FROM public.orders WHERE id=ids[i];
    payment:=public.begin_checkout_test_payment(NULL,keys[i],ref);
    IF payment->>'created'<>'true' THEN RAISE EXCEPTION 'FAIL: fixture payment initialization'; END IF;
    IF i<>3 THEN
      LOOP
        txn:=((random()*9000000000000000)::bigint+1000000000000000)::text;
        EXIT WHEN NOT EXISTS(SELECT 1 FROM public.payments WHERE provider_transaction_id=txn);
      END LOOP;
      IF NOT public.record_verified_test_payment(NULL,keys[i],payment->>'reference',210000,txn)
      THEN RAISE EXCEPTION 'FAIL: fixture payment verification'; END IF;
    END IF;
  END LOOP;
  UPDATE public.orders SET payment_status='review_required' WHERE id=review;
  UPDATE public.orders SET status='confirmed',payment_status='paid',paid_at=now() WHERE id=legacy;
  UPDATE public.orders SET inventory_finalized_at=NULL WHERE id=bad_stock;
  -- Associate one isolated fixture with the real customer only in this rollback transaction.
  UPDATE public.orders SET user_id=customer WHERE id=unpaid;
  SELECT stock_quantity INTO stock_before FROM public.products WHERE id=pid;
  IF stock_before<>16 THEN RAISE EXCEPTION 'FAIL: fixture stock deduction'; END IF;
  SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY o.id) FROM public.orders o WHERE id=ANY(ids)),
    'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.payments p WHERE order_id=ANY(ids)),
    'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY li.id) FROM public.order_items li WHERE order_id=ANY(ids)),
    'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids)))
    INTO snapshot_before;
  SELECT updated_at INTO old_version FROM public.orders WHERE id=paid;

  -- Ordinary customer may see own order through RLS but cannot read management or mutate.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  denied:=false; BEGIN PERFORM public.admin_get_order_management(unpaid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=unpaid) OR EXISTS(SELECT 1 FROM public.orders WHERE id=paid)
  THEN RAISE EXCEPTION 'FAIL: customer RLS/management isolation'; END IF;
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version,'processing','preparing_order'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer mutation'; END IF;
  EXECUTE 'RESET ROLE';

  -- Verified staff without an audited session cannot mutate.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version,'processing','preparing_order'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied OR NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: audited session gate'; END IF;
  ctx:=public.admin_get_order_management(paid);
  IF ctx->'control'->>'nextStatus' IS DISTINCT FROM 'processing' OR jsonb_array_length(ctx->'history')<>0
    OR ctx->'detail'->>'status'<>'confirmed' OR public.admin_get_order_management(gen_random_uuid()) IS NOT NULL
    OR ctx::text ~ '(provider_reference|providerReference|provider_transaction_id|providerTransactionId|checkoutKey|checkout_key|actorId|actor_id)'
  THEN RAISE EXCEPTION 'FAIL: initial control or safe projection'; END IF;

  -- No skips, backwards transition, stale expected version or incorrect reason.
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version,'shipped','dispatch_recorded'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: skipped status'; END IF;
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version-interval '1 microsecond','processing','preparing_order'); EXCEPTION WHEN serialization_failure THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: stale timestamp'; END IF;
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version,'processing','delivery_confirmed'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: invalid reason'; END IF;
  denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,'confirmed',old_version,'cancelled','customer_requested'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: paid cancellation'; END IF;

  -- Every unresolved payment or stock state is blocked by the DB, not just UI.
  FOR i IN 3..6 LOOP
    ctx:=public.admin_get_order_management(ids[i]);
    IF ctx->'control'->>'nextStatus' IS NOT NULL OR ctx->'control'->>'blocker' IS DISTINCT FROM
      (CASE i WHEN 3 THEN 'payment_attempt' WHEN 4 THEN 'payment_review' WHEN 5 THEN 'payment_review' ELSE 'inventory_review' END)
    THEN RAISE EXCEPTION 'FAIL: blocker %',i; END IF;
    current_status:=ctx->'detail'->>'status';current_version:=(ctx->'detail'->>'updatedAt')::timestamptz;
    denied:=false;
    BEGIN PERFORM public.admin_change_order_status(ids[i],current_status,current_version,
      CASE WHEN i IN (3,4) THEN 'cancelled' ELSE 'processing' END,
      CASE WHEN i IN (3,4) THEN 'checkout_abandoned' ELSE 'preparing_order' END);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL: blocked order mutation %',i; END IF;
  END LOOP;

  -- All three forward transitions, including a stale retry from the original page.
  FOR i IN 1..3 LOOP
    ctx:=public.admin_get_order_management(paid);
    current_status:=ctx->'detail'->>'status';current_version:=(ctx->'detail'->>'updatedAt')::timestamptz;
    target_status:=(ARRAY['processing','shipped','delivered'])[i];target_reason:=(ARRAY['preparing_order','dispatch_recorded','delivery_confirmed'])[i];
    IF ctx->'control'->>'nextStatus' IS DISTINCT FROM target_status OR NOT public.admin_change_order_status(paid,current_status,current_version,target_status,target_reason)
    THEN RAISE EXCEPTION 'FAIL: sequential transition %',i; END IF;
    denied:=false; BEGIN PERFORM public.admin_change_order_status(paid,current_status,current_version,target_status,target_reason); EXCEPTION WHEN serialization_failure THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL: stale duplicate %',i; END IF;
  END LOOP;
  ctx:=public.admin_get_order_management(paid);
  IF ctx->'detail'->>'status'<>'delivered' OR ctx->'control'->>'blocker'<>'terminal'
    OR jsonb_array_length(ctx->'history')<>3 OR ctx->'history'->0->>'to'<>'delivered' OR ctx->'history'->2->>'from'<>'confirmed'
    OR ctx->'history'->0->>'actorRole'<>'super_admin'
  THEN RAISE EXCEPTION 'FAIL: final status or history'; END IF;

  IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: logout'; END IF;
  ctx:=NULL; denied:=false; BEGIN PERFORM public.admin_get_order_management(paid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: revoked session'; END IF;
  EXECUTE 'RESET ROLE';

  -- Exact role matrix: test ability to execute a valid change inside a rolled-back subtransaction.
  FOR j IN 1..7 LOOP
    role_name:=(ARRAY['super_admin','store_admin','order_manager','customer_support','product_manager','finance_manager','analyst'])[j];
    INSERT INTO novamart_admin.members(user_id,role,active) VALUES(customer,role_name,true)
      ON CONFLICT(user_id) DO UPDATE SET role=excluded.role,active=true;
    SELECT updated_at INTO current_version FROM public.orders WHERE id=unpaid;
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claim.sub',customer::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: fixture role session %',role_name; END IF;
    should_read:=j<=4;should_write:=j<=3;
    denied:=false;
    BEGIN ctx:=public.admin_get_order_management(unpaid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF denied=should_read OR (j=4 AND ctx->'control'->>'blocker' IS DISTINCT FROM 'read_only') THEN RAISE EXCEPTION 'FAIL: read role %',role_name; END IF;
    ok:=false;
    BEGIN
      PERFORM public.admin_change_order_status(unpaid,'pending_payment',current_version,'cancelled','duplicate_order');
      RAISE EXCEPTION 'rollback simulated role change' USING ERRCODE='P8888';
    EXCEPTION WHEN SQLSTATE 'P8888' THEN ok:=true; WHEN insufficient_privilege THEN ok:=false; END;
    IF ok IS DISTINCT FROM should_write THEN RAISE EXCEPTION 'FAIL: write role %',role_name; END IF;
    EXECUTE 'RESET ROLE';
  END LOOP;
  UPDATE novamart_admin.members SET role='order_manager',active=false WHERE user_id=customer;
  EXECUTE 'SET LOCAL ROLE authenticated';
  denied:=false; BEGIN PERFORM public.admin_change_order_status(unpaid,'pending_payment',current_version,'cancelled','duplicate_order'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: inactive role'; END IF;
  EXECUTE 'RESET ROLE';
  DELETE FROM novamart_admin.members WHERE user_id=customer;

  -- Safe cancellation of the unpaid order: no payment or reservation is created.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: new staff session'; END IF;
  ctx:=public.admin_get_order_management(unpaid);
  IF ctx->'control'->>'nextStatus'<>'cancelled' OR NOT public.admin_change_order_status(unpaid,'pending_payment',(ctx->'detail'->>'updatedAt')::timestamptz,'cancelled','customer_requested')
  THEN RAISE EXCEPTION 'FAIL: safe cancellation'; END IF;
  ctx:=public.admin_get_order_management(unpaid);
  IF ctx->'detail'->>'status'<>'cancelled' OR ctx->'detail'->>'paymentStatus'<>'unpaid' OR ctx->'control'->>'blocker'<>'terminal'
    OR jsonb_array_length(ctx->'history')<>1 THEN RAISE EXCEPTION 'FAIL: cancellation state'; END IF;
  EXECUTE 'RESET ROLE';
  SELECT order_reference INTO ref FROM public.orders WHERE id=unpaid;
  denied:=false; BEGIN PERFORM public.begin_checkout_test_payment(customer,keys[2],ref); EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='ORDER_NOT_PAYABLE'; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: cancelled order still payable'; END IF;
  -- A repeated verified Paystack callback must remain idempotent after fulfilment.
  SELECT provider_reference,provider_transaction_id INTO ref,txn FROM public.payments WHERE order_id=paid;
  IF NOT public.record_verified_test_payment(NULL,keys[1],ref,210000,txn)
    OR (SELECT status FROM public.orders WHERE id=paid)<>'delivered'
  THEN RAISE EXCEPTION 'FAIL: payment retry reset a fulfilled order'; END IF;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=unpaid AND status='cancelled') OR EXISTS(SELECT 1 FROM public.orders WHERE id=paid)
  THEN RAISE EXCEPTION 'FAIL: customer cannot see own status or RLS leaked another order'; END IF;
  EXECUTE 'RESET ROLE';

  SELECT jsonb_build_object('orders',(SELECT jsonb_agg(to_jsonb(o)-'status'-'updated_at' ORDER BY o.id) FROM public.orders o WHERE id=ANY(ids)),
    'payments',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.payments p WHERE order_id=ANY(ids)),
    'items',(SELECT jsonb_agg(to_jsonb(li) ORDER BY li.id) FROM public.order_items li WHERE order_id=ANY(ids)),
    'holds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.inventory_reservations r JOIN public.order_items li ON li.id=r.order_item_id WHERE li.order_id=ANY(ids)))
    INTO snapshot_after;
  SELECT count(*) INTO audit_count FROM novamart_admin.audit_log WHERE actor_id=staff AND
    (event LIKE 'order_status_changed:'||paid::text||':%' OR event LIKE 'order_status_changed:'||unpaid::text||':%');
  IF snapshot_before IS DISTINCT FROM snapshot_after OR (SELECT stock_quantity FROM public.products WHERE id=pid)<>stock_before
    OR audit_count<>4 OR (SELECT count(*) FROM novamart_admin.order_status_history WHERE order_id=ANY(ids) AND actor_id=staff)<>4
    OR EXISTS(SELECT 1 FROM novamart_admin.order_status_history WHERE order_id=ANY(ids) AND actor_id<>staff)
  THEN RAISE EXCEPTION 'FAIL: payment/stock/snapshot changed or atomic audit missing'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 8.2 status transitions, RBAC, stale writes, cancellation, payment and inventory isolation, audit history; fixtures rolled back' AS result;
