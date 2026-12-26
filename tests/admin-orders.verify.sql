-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Development Supabase only: run entire query after Phase 8.1 migration.
-- Requires an active verified super administrator, an ordinary verified customer,
-- and one catalogue product. Synthetic order/payment/hold fixtures roll back.
BEGIN;
DO $test$
DECLARE
  staff uuid; customer uuid; pid uuid; first_id uuid; paid_id uuid; hold_item uuid;
  marker text:='phase81-'||replace(gen_random_uuid()::text,'-','');
  fixture_ids uuid[]:='{}'; oid uuid; item_id uuid;
  i integer; stat text; pay text; expected integer; payload jsonb; detail jsonb;
  role_name text; denied boolean; should_allow boolean; command text;
  before_rows jsonb; after_rows jsonb; k uuid;
  list_fn text:='public.admin_list_orders(text,text,text,text,integer,text,integer,integer)';
  detail_fn text:='public.admin_get_order_detail(uuid)';
BEGIN
  SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.role='super_admin' AND m.active AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT id INTO pid FROM public.products WHERE currency='NGN' LIMIT 1;
  IF staff IS NULL OR customer IS NULL OR pid IS NULL THEN RAISE EXCEPTION 'Need active verified super administrator, ordinary verified customer and a catalogue product'; END IF;

  IF has_function_privilege('anon',list_fn,'EXECUTE') OR has_function_privilege('anon',detail_fn,'EXECUTE')
    OR has_function_privilege('service_role',list_fn,'EXECUTE') OR has_function_privilege('service_role',detail_fn,'EXECUTE')
    OR NOT has_function_privilege('authenticated',list_fn,'EXECUTE') OR NOT has_function_privilege('authenticated',detail_fn,'EXECUTE')
    OR has_table_privilege('authenticated','public.orders','INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.order_items','INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.payments','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.inventory_reservations','SELECT,INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: grants'; END IF;

  FOR i IN 1..12 LOOP
    stat:=CASE i WHEN 1 THEN 'pending_payment' WHEN 2 THEN 'confirmed' WHEN 3 THEN 'processing'
      WHEN 4 THEN 'shipped' WHEN 5 THEN 'delivered' WHEN 6 THEN 'cancelled' WHEN 7 THEN 'expired' ELSE 'pending_payment' END;
    pay:=CASE WHEN i IN (2,3,4,5) THEN 'paid' WHEN i=6 THEN 'refunded' WHEN i=7 THEN 'partially_refunded' WHEN i=8 THEN 'review_required' ELSE 'unpaid' END;
    INSERT INTO public.orders(user_id,checkout_key,guest_access_token_hash,checkout_fingerprint,contact_email,recipient_name,phone,
      address_line1,address_line2,city,state,postal_code,shipping_method_name,subtotal_kobo,shipping_kobo,status,payment_status,created_at,paid_at,inventory_managed,inventory_finalized_at)
    VALUES(CASE WHEN i%2=0 THEN customer ELSE NULL END,gen_random_uuid(),
      CASE WHEN i=1 THEN replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','') ELSE NULL END,
      repeat('a',64),marker||'@example.invalid',marker||' Recipient '||i,'08000000000',
      'Fixture street','Apartment 2','Ikeja','Lagos','100001','Demo delivery',10000+100*i,1000,stat,pay,
      CASE WHEN i=12 THEN now()-interval '100 days' ELSE now()-i*interval '1 hour' END,
      CASE WHEN pay='paid' THEN now() ELSE NULL END,true,CASE WHEN i=2 THEN now() ELSE NULL END)
    RETURNING id INTO oid;
    fixture_ids:=array_append(fixture_ids,oid);
    INSERT INTO public.order_items(order_id,product_id,product_name,sku,variant_options,unit_price_kobo,quantity)
      VALUES(oid,pid,marker||' Saved product',marker||'-SKU','{"colour":"Blue","size":"M"}',5000+50*i,2)
      RETURNING id INTO item_id;
    IF i=1 THEN first_id:=oid;hold_item:=item_id; END IF;
    IF i=2 THEN paid_id:=oid; END IF;
  END LOOP;
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at) VALUES(hold_item,2,'held',now()+interval '30 minutes');
  INSERT INTO public.payments(order_id,provider_reference,provider_transaction_id,amount_kobo,environment,status,verified_at,authorization_url)
    VALUES(paid_id,'NMTEST-'||replace(gen_random_uuid()::text,'-',''),'fixture-'||marker,11200,'test','success',now(),'https://checkout.paystack.com/fixture-only');
  SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO before_rows FROM public.orders o WHERE id=ANY(fixture_ids);

  -- A verified staff JWT without its audited session must not access order data.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  denied:=false;
  BEGIN PERFORM public.admin_list_orders(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: missing audited session'; END IF;
  IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: audited session'; END IF;
  IF EXISTS(SELECT 1 FROM public.orders WHERE id=ANY(fixture_ids)) THEN RAISE EXCEPTION 'FAIL: staff direct table RLS'; END IF;

  payload:=public.admin_list_orders(marker);
  IF (payload->>'total')::integer<>12 OR (payload->>'page')::integer<>1 OR (payload->>'pages')::integer<>2
    OR jsonb_array_length(payload->'rows')<>10 OR (payload->'rows'->0->>'id')::uuid<>first_id
    OR payload->'rows'->0->>'totalKobo'<>'11100' OR (payload->'rows'->0->>'units')::integer<>2
    OR payload->'rows'->0->>'customerType'<>'guest' OR payload->'rows'->0 ? 'contactEmail'
    OR payload->'rows'->0 ? 'phone' OR payload->'rows'->0 ? 'address_line1'
  THEN RAISE EXCEPTION 'FAIL: list projection, count, order or pagination'; END IF;

  payload:=public.admin_list_orders(marker,'all','all','all',0,'newest',99,10);
  IF (payload->>'page')::integer<>2 OR jsonb_array_length(payload->'rows')<>2 OR (payload->'rows'->1->>'id')::uuid<>fixture_ids[12]
  THEN RAISE EXCEPTION 'FAIL: page clamping'; END IF;
  payload:=public.admin_list_orders(upper(marker)||'@EXAMPLE.INVALID','confirmed','paid','account',7,'newest',1,20);
  IF (payload->>'total')::integer<>1 OR (payload->'rows'->0->>'id')::uuid<>paid_id THEN RAISE EXCEPTION 'FAIL: combined email/status/payment/customer/date filters'; END IF;
  IF (public.admin_list_orders(marker||'-SKU')->>'total')::integer<>12 OR (public.admin_list_orders(marker||' Saved product')->>'total')::integer<>12
    OR (public.admin_list_orders(marker||' Recipient 1')->>'total')::integer<>4 -- 1, 10, 11, 12
  THEN RAISE EXCEPTION 'FAIL: snapshot search'; END IF;
  IF (public.admin_list_orders(marker,'all','all','guest',0,'newest',1,50)->>'total')::integer<>6
    OR (public.admin_list_orders(marker,'all','all','account',0,'newest',1,50)->>'total')::integer<>6
    OR (public.admin_list_orders(marker,'all','all','all',7,'newest',1,50)->>'total')::integer<>11
  THEN RAISE EXCEPTION 'FAIL: account/guest or Lagos period filter'; END IF;
  IF (public.admin_list_orders(marker,'all','all','all',0,'oldest')->'rows'->0->>'id')::uuid<>fixture_ids[12]
    OR (public.admin_list_orders(marker,'all','all','all',0,'total_desc')->'rows'->0->>'id')::uuid<>fixture_ids[12]
    OR (public.admin_list_orders(marker,'all','all','all',0,'total_asc')->'rows'->0->>'id')::uuid<>first_id
  THEN RAISE EXCEPTION 'FAIL: sorting'; END IF;
  IF (public.admin_list_orders(marker||'%_')->>'total')::integer<>0
    OR (public.admin_list_orders(marker||'not-found')->>'total')::integer<>0
  THEN RAISE EXCEPTION 'FAIL: literal/empty search'; END IF;

  detail:=public.admin_get_order_detail(first_id);
  IF detail->>'customerType'<>'guest' OR detail->>'contactEmail'<>marker||'@example.invalid'
    OR detail->'delivery'->>'address1'<>'Fixture street' OR detail->'delivery'->>'shippingMethod'<>'Demo delivery'
    OR detail->>'subtotalKobo'<>'10100' OR detail->>'shippingKobo'<>'1000' OR detail->>'totalKobo'<>'11100'
    OR detail->'items'->0->>'name'<>marker||' Saved product' OR detail->'items'->0->>'sku'<>marker||'-SKU'
    OR detail->'items'->0->'options'->>'colour'<>'Blue' OR detail->'items'->0->>'lineTotalKobo'<>'10100'
    OR (detail->'inventory'->>'heldUnits')::integer<>2 OR detail->'payment'->>'mode'<>'none'
    OR NOT (detail->>'snapshotMatchesSubtotal')::boolean
  THEN RAISE EXCEPTION 'FAIL: guest snapshot and stock read'; END IF;
  detail:=public.admin_get_order_detail(paid_id);
  IF detail->>'customerType'<>'account' OR detail->>'paymentStatus'<>'paid' OR detail->'payment'->>'mode'<>'test'
    OR (detail->'payment'->>'attemptCount')::integer<>1 OR detail->'inventory'->>'finalizedAt' IS NULL
    OR detail::text ~ '(checkout_key|checkoutKey|guest_access_token|guestAccessToken|checkout_fingerprint|authorization_url|authorizationUrl|provider_reference|providerReference|provider_transaction_id|providerTransactionId|fixture-only|fixture-phase81)'
  THEN RAISE EXCEPTION 'FAIL: payment summary or restricted field exposure'; END IF;
  IF public.admin_get_order_detail(gen_random_uuid()) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: missing order'; END IF;
  FOREACH command IN ARRAY ARRAY[
    'SELECT public.admin_list_orders(NULL)',
    'SELECT public.admin_list_orders(repeat(''x'',101))',
    'SELECT public.admin_list_orders('''',''bad'')',
    'SELECT public.admin_list_orders('''',''all'',''bad'')',
    'SELECT public.admin_list_orders('''',''all'',''all'',''bad'')',
    'SELECT public.admin_list_orders('''',''all'',''all'',''all'',1)',
    'SELECT public.admin_list_orders('''',''all'',''all'',''all'',0,''bad'')',
    'SELECT public.admin_list_orders('''',''all'',''all'',''all'',0,''newest'',0,10)',
    'SELECT public.admin_list_orders('''',''all'',''all'',''all'',0,''newest'',1,1000)'
  ] LOOP
    denied:=false;
    BEGIN EXECUTE command; EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL: invalid filters'; END IF;
  END LOOP;
  IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: revoke test session'; END IF;
  denied:=false;
  BEGIN PERFORM public.admin_get_order_detail(first_id); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: revoked session'; END IF;
  EXECUTE 'RESET ROLE';

  -- A normal customer may retain their own RLS history, but not use staff RPCs.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  denied:=false;
  BEGIN PERFORM public.admin_list_orders(marker); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied OR NOT EXISTS(SELECT 1 FROM public.orders WHERE id=paid_id) OR EXISTS(SELECT 1 FROM public.orders WHERE id=first_id)
  THEN RAISE EXCEPTION 'FAIL: customer route or RLS isolation'; END IF;
  EXECUTE 'RESET ROLE';

  -- Simulate all seven roles without modifying any real staff account.
  FOREACH role_name IN ARRAY ARRAY['super_admin','store_admin','order_manager','customer_support','product_manager','finance_manager','analyst'] LOOP
    INSERT INTO novamart_admin.members(user_id,role,active) VALUES(customer,role_name,true)
      ON CONFLICT (user_id) DO UPDATE SET role=excluded.role,active=true;
    k:=gen_random_uuid();
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claim.sub',customer::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',k)::text,true);
    IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: role test session registration %',role_name; END IF;
    should_allow:=role_name IN ('super_admin','store_admin','order_manager','customer_support');
    denied:=false;
    BEGIN payload:=public.admin_list_orders(marker); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF denied=should_allow THEN RAISE EXCEPTION 'FAIL: listing role %',role_name; END IF;
    denied:=false;
    BEGIN detail:=public.admin_get_order_detail(first_id); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF denied=should_allow THEN RAISE EXCEPTION 'FAIL: detail role %',role_name; END IF;
    IF should_allow AND ((payload->>'total')::integer<>12 OR detail->>'id'<>first_id::text) THEN RAISE EXCEPTION 'FAIL: authorized role projection %',role_name; END IF;
    EXECUTE 'RESET ROLE';
  END LOOP;
  UPDATE novamart_admin.members SET role='order_manager',active=false WHERE user_id=customer;
  EXECUTE 'SET LOCAL ROLE authenticated';
  denied:=false;
  BEGIN PERFORM public.admin_list_orders(marker); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: inactive staff'; END IF;
  EXECUTE 'RESET ROLE';

  SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO after_rows FROM public.orders o WHERE id=ANY(fixture_ids);
  IF before_rows IS DISTINCT FROM after_rows OR (SELECT count(*) FROM public.payments WHERE order_id=paid_id)<>1
    OR NOT EXISTS(SELECT 1 FROM public.inventory_reservations WHERE order_item_id=hold_item AND status='held' AND quantity=2)
    OR (SELECT count(*) FROM public.order_items WHERE order_id=ANY(fixture_ids))<>12
  THEN RAISE EXCEPTION 'FAIL: order read changed records'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 8.1 orders, filters, pagination, snapshots, RBAC, RLS, payment summary and read-only isolation; fixtures rolled back' AS result;
