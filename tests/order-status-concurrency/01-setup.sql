-- DEVELOPMENT ONLY: stop NovaMart and ngrok. Run once per scenario.
-- Committed isolated fixture required for overlapping independent connections.
BEGIN;
DO $test$
DECLARE cat uuid; pid uuid; actor uuid; s public.shipping_methods%ROWTYPE; result jsonb;
  k constant uuid:='fa820001-0000-4000-8000-000000000001';
  session_key constant uuid:='fa820001-0000-4000-8000-000000000002';
  fixture_slug constant text:='nm-status-race-82-f53e9b';
BEGIN
  IF EXISTS(SELECT 1 FROM public.categories WHERE categories.slug='nm-status-race-82-f53e9b')
    OR EXISTS(SELECT 1 FROM public.orders WHERE checkout_key=k)
    OR EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=session_key)
  THEN RAISE EXCEPTION 'Existing Phase 8.2 fixture: run 05-cleanup.sql before repeating'; END IF;
  SELECT m.user_id INTO actor FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  IF actor IS NULL THEN RAISE EXCEPTION 'Requires active verified super administrator'; END IF;
  INSERT INTO public.categories(name,slug) VALUES('Status Race 82',fixture_slug) RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status)
    VALUES(cat,'Status Race Lamp 82','nm-status-race-lamp-82-f53e9b','NM-STATUS-RACE-82-'||upper(replace(gen_random_uuid()::text,'-','')),
      'Temporary isolated order status race fixture',100000,4,'active') RETURNING id INTO pid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
    VALUES(fixture_slug,'Temporary status race delivery',10000,'Lagos',1,2,true) RETURNING * INTO s;
  result:=public.create_checkout_order(NULL,k,repeat('8',64),
    '{"email":"nm-status-race-82@example.invalid","name":"Status Race Fixture","phone":"08000000000","address1":"Fixture Street","address2":"","city":"Ikeja","state":"Lagos","postal":""}',
    jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'description',s.description,'fee_kobo',s.fee_kobo,'currency',s.currency,'destination_state',s.destination_state,'min_delivery_days',s.min_delivery_days,'max_delivery_days',s.max_delivery_days),
    jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',3,'expectedPrice',100000)));
  IF result->>'status' IS DISTINCT FROM 'pending_payment' THEN RAISE EXCEPTION 'Fixture order not created'; END IF;
  -- Synthetic audited-session gate fixture; not a real Auth token/session.
  -- No signed JWT is created. Cleanup removes only this exact grant.
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id) VALUES(session_key,actor);
END;$test$;
COMMIT;
SELECT 'READY - isolated unpaid order, stock 4 and quantity 3' AS result;
