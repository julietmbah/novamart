-- Development database only. Creates test orders and rolls them back.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $test$
DECLARE a uuid;b uuid;k uuid:=gen_random_uuid();ak uuid:=gen_random_uuid();pid uuid;vid uuid;price integer;stock integer;s public.shipping_methods%ROWTYPE;details jsonb;shipping jsonb;lines jsonb;r jsonb;r2 jsonb;oid uuid;aid uuid;denied boolean;f text:=repeat('a',64);
BEGIN
  IF has_function_privilege('anon','public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'FAIL: order function permissions'; END IF;
  IF NOT (SELECT pc.relrowsecurity FROM pg_catalog.pg_class AS pc WHERE pc.oid='public.orders'::regclass) OR has_table_privilege('anon','public.orders','SELECT') OR has_table_privilege('authenticated','public.orders','INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'FAIL: order table permissions'; END IF;
  SELECT id INTO a FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY id LIMIT 1;
  SELECT id INTO b FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) AND id<>a ORDER BY id LIMIT 1;
  IF a IS NULL OR b IS NULL THEN RAISE EXCEPTION 'Two verified test accounts required.'; END IF;
  SELECT p.id,p.price,p.stock_quantity INTO pid,price,stock FROM public.products p WHERE p.status='active' AND NOT p.has_variants AND p.stock_quantity>=1 ORDER BY id LIMIT 1;
  IF pid IS NULL THEN SELECT p.id,v.id,v.price,v.stock_quantity INTO pid,vid,price,stock FROM public.products p JOIN public.product_variants v ON v.product_id=p.id WHERE p.status='active' AND p.has_variants AND v.is_active AND v.stock_quantity>=1 LIMIT 1; END IF;
  IF pid IS NULL THEN RAISE EXCEPTION 'An active in-stock product is required.'; END IF;
  SELECT * INTO s FROM public.shipping_methods WHERE is_active AND (destination_state='Lagos' OR destination_state IS NULL) ORDER BY fee_kobo LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'An active Lagos or nationwide delivery option is required.'; END IF;
  details:=jsonb_build_object('email','checkout-test@example.com','name','Test Customer','phone','08012345678','address1','10 Test Street','address2','','city','Ikeja','state','Lagos','postal','');
  shipping:=jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'description',s.description,'fee_kobo',s.fee_kobo,'currency',s.currency,'destination_state',s.destination_state,'min_delivery_days',s.min_delivery_days,'max_delivery_days',s.max_delivery_days);
  lines:=jsonb_build_array(jsonb_build_object('productId',pid,'variantId',vid,'quantity',1,'expectedPrice',price));
  -- Check execution using the actual API role (not only the SQL editor owner).
  EXECUTE 'SET LOCAL ROLE service_role';
  r:=public.create_checkout_order(NULL,k,f,details,shipping,lines);
  r2:=public.create_checkout_order(NULL,k,f,details,shipping,lines);
  EXECUTE 'RESET ROLE';
  IF r IS DISTINCT FROM r2 OR r->>'status'<>'pending_payment' OR r->>'paymentStatus'<>'unpaid' OR (r->>'totalKobo')::bigint<>price::bigint+s.fee_kobo THEN RAISE EXCEPTION 'FAIL: receipt/duplicate/total'; END IF;
  SELECT id INTO oid FROM public.orders WHERE checkout_key=k AND user_id IS NULL;
  IF oid IS NULL OR (SELECT count(*) FROM public.order_items WHERE order_id=oid AND unit_price_kobo=price AND quantity=1)<>1 OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=oid) OR EXISTS(SELECT 1 FROM public.inventory_reservations ir JOIN public.order_items oi ON oi.id=ir.order_item_id WHERE oi.order_id=oid) THEN RAISE EXCEPTION 'FAIL: order snapshots or unexpected payment/reservation'; END IF;
  IF (CASE WHEN vid IS NULL THEN (SELECT stock_quantity FROM public.products WHERE id=pid) ELSE (SELECT stock_quantity FROM public.product_variants WHERE id=vid) END) IS DISTINCT FROM stock THEN RAISE EXCEPTION 'FAIL: stock was changed'; END IF;
  denied:=false;BEGIN PERFORM public.create_checkout_order(NULL,k,repeat('b',64),details,shipping,lines);EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='CHECKOUT_KEY_USED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: reused key with changed request'; END IF;
  denied:=false;BEGIN PERFORM public.create_checkout_order(a,k,f,details,shipping,lines);EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='CHECKOUT_KEY_USED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: reused key with different account'; END IF;
  denied:=false;BEGIN PERFORM public.create_checkout_order(NULL,gen_random_uuid(),f,details,shipping,jsonb_build_array((lines->0)||jsonb_build_object('expectedPrice',CASE WHEN price=1 THEN 2 ELSE price-1 END)));EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='CART_CHANGED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: changed price'; END IF;
  denied:=false;BEGIN PERFORM public.create_checkout_order(NULL,gen_random_uuid(),f,details,shipping||jsonb_build_object('fee_kobo',CASE WHEN s.fee_kobo=0 THEN 1 ELSE s.fee_kobo-1 END),lines);EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='DELIVERY_CHANGED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: changed fee'; END IF;
  IF stock<99 THEN
    denied:=false;BEGIN PERFORM public.create_checkout_order(NULL,gen_random_uuid(),f,details,shipping,jsonb_build_array((lines->0)||jsonb_build_object('quantity',stock+1)));EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='CART_CHANGED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: insufficient stock'; END IF;
  END IF;
  denied:=false;BEGIN PERFORM public.create_checkout_order(NULL,gen_random_uuid(),f,details,shipping,lines||lines);EXCEPTION WHEN invalid_parameter_value THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: duplicate lines'; END IF;
  -- Save a temporary cart for account A; rollback restores original state.
  INSERT INTO public.customer_shopping(user_id,items) VALUES(a,jsonb_build_array((lines->0)-'expectedPrice')) ON CONFLICT(user_id) DO UPDATE SET items=EXCLUDED.items;
  r:=public.create_checkout_order(a,ak,f,details,shipping,lines);
  SELECT id INTO aid FROM public.orders WHERE checkout_key=ak AND user_id=a;
  IF aid IS NULL THEN RAISE EXCEPTION 'FAIL: account order'; END IF;
  UPDATE public.customer_shopping SET items='[]'::jsonb WHERE user_id=a;
  denied:=false;BEGIN PERFORM public.create_checkout_order(a,gen_random_uuid(),f,details,shipping,lines);EXCEPTION WHEN raise_exception THEN denied:=SQLERRM='CART_CHANGED';END;IF NOT denied THEN RAISE EXCEPTION 'FAIL: stale account cart'; END IF;
  PERFORM set_config('request.jwt.claim.sub',a::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=aid) OR NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=aid) OR EXISTS(SELECT 1 FROM public.orders WHERE id=oid) THEN RAISE EXCEPTION 'FAIL: account A visibility'; END IF;
  PERFORM set_config('request.jwt.claim.sub',b::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  IF EXISTS(SELECT 1 FROM public.orders WHERE id IN (aid,oid)) OR EXISTS(SELECT 1 FROM public.order_items WHERE order_id IN (aid,oid)) THEN RAISE EXCEPTION 'FAIL: account B visibility'; END IF;
  EXECUTE 'RESET ROLE';
END;
$test$;
ROLLBACK;
SELECT 'PASS - Phase 5.5 unpaid order creation, totals and isolation; changes rolled back' AS result;
