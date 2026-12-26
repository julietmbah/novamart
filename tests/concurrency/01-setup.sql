-- DEVELOPMENT DATABASE ONLY. Stop NovaMart and ngrok before running.
-- Temporary committed fixtures are required so two independent sessions can see them.
-- Run 05-cleanup.sql after the test, including after a failed test.
BEGIN;
DO $test$
DECLARE
  cat uuid; pid uuid; s public.shipping_methods%ROWTYPE;
  details jsonb:='{"email":"nm-concurrency-582@example.com","name":"Concurrency Test","phone":"08012345678","address1":"10 Test Street","address2":"","city":"Ikeja","state":"Lagos","postal":""}'::jsonb;
  shipping jsonb; a jsonb; b jsonb;
BEGIN
  IF EXISTS(SELECT 1 FROM public.categories WHERE slug='nm-concurrency-582-f6a7e2') OR EXISTS(SELECT 1 FROM public.orders WHERE checkout_key IN ('fa582001-0000-4000-8000-000000000001','fa582001-0000-4000-8000-000000000002')) THEN
    RAISE EXCEPTION 'Existing test fixture: run 05-cleanup.sql before repeating';
  END IF;
  INSERT INTO public.categories(name,slug) VALUES('Concurrency Test 582','nm-concurrency-582-f6a7e2') RETURNING id INTO cat;
  INSERT INTO public.products(category_id,name,slug,sku,description,price,stock_quantity,status) VALUES(cat,'Concurrency Test Lamp 582','nm-concurrency-lamp-582-f6a7e2','NM-CONCURRENCY-582-'||upper(replace(gen_random_uuid()::text,'-','')),'Temporary isolated concurrency test fixture',100000,4,'active') RETURNING id INTO pid;
  INSERT INTO public.shipping_methods(code,name,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active) VALUES('nm-concurrency-582-f6a7e2','Temporary concurrency delivery',10000,'Lagos',1,2,true) RETURNING * INTO s;
  shipping:=jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'description',s.description,'fee_kobo',s.fee_kobo,'currency',s.currency,'destination_state',s.destination_state,'min_delivery_days',s.min_delivery_days,'max_delivery_days',s.max_delivery_days);
  a:=public.create_checkout_order(NULL,'fa582001-0000-4000-8000-000000000001',repeat('a',64),details,shipping,jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',3,'expectedPrice',100000)));
  b:=public.create_checkout_order(NULL,'fa582001-0000-4000-8000-000000000002',repeat('b',64),details,shipping,jsonb_build_array(jsonb_build_object('productId',pid,'variantId',NULL,'quantity',2,'expectedPrice',100000)));
  IF a->>'status'<>'pending_payment' OR b->>'status'<>'pending_payment' THEN RAISE EXCEPTION 'Fixture order creation failed'; END IF;
END;$test$;
COMMIT;
SELECT 'READY - isolated product with 4 units and two unpaid orders requesting 3 and 2' AS result;
