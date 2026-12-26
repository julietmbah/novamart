-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY. Run the entire script with the app and ngrok stopped.
-- All fixture rows and audit events are rolled back; SKU sequence gaps are normal.
-- No Storage objects, payment attempts or provider requests are created.
-- Requires the Phase 7.4.6.1 readiness migration.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $test$
DECLARE
  v_admin uuid;
  v_customer uuid;
  v_category uuid;
  v_id uuid;
  v_other uuid;
  v_variant uuid;
  v_probe uuid;
  v_order uuid;
  v_item uuid;
  v_data jsonb;
  v_version text;
  v_old_version text;
  v_sku text;
  v_variant_sku text;
  v_prefix text:='publication-verify-'||replace(gen_random_uuid()::text,'-','');
  v_denied boolean;
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.admin_get_product_publication(uuid)','public.admin_change_product_status(uuid,text,text)'
  ] LOOP
    IF NOT has_function_privilege('authenticated',v_signature,'EXECUTE')
      OR has_function_privilege('anon',v_signature,'EXECUTE')
      OR has_function_privilege('service_role',v_signature,'EXECUTE')
    THEN RAISE EXCEPTION 'FAIL: grants %',v_signature; END IF;
  END LOOP;
  IF has_table_privilege('authenticated','public.products','UPDATE')
    OR has_table_privilege('anon','public.products','UPDATE')
    OR has_function_privilege('authenticated','novamart_admin.product_publication_snapshot(uuid,timestamptz)','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: direct writes or private helper grants'; END IF;
  SELECT m.user_id INTO v_admin FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF v_admin IS NULL OR v_customer IS NULL THEN RAISE EXCEPTION 'Verification requires a verified super administrator and ordinary customer.'; END IF;

  INSERT INTO public.categories(name,slug) VALUES('Publication fixture',v_prefix) RETURNING id INTO v_category;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_data:=public.admin_create_product_draft('Publication fixture',NULL,v_prefix,v_category,NULL,NULL,NULL,'Temporary publication fixture',100000,NULL,20,5);
  v_id:=(v_data->>'id')::uuid;
  v_sku:=v_data->>'sku';
  v_data:=public.admin_create_product_draft('Empty stock fixture',NULL,v_prefix||'-empty',v_category,NULL,NULL,NULL,'Temporary empty stock',100000,NULL,0,5);
  v_other:=(v_data->>'id')::uuid;
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->>'status' IS DISTINCT FROM 'draft' OR v_data->'checks'->>'image' IS DISTINCT FROM 'false'
    OR v_data->>'available' IS DISTINCT FROM '20' OR v_data->>'held' IS DISTINCT FROM '0'
  THEN RAISE EXCEPTION 'FAIL: draft snapshot'; END IF;
  v_old_version:=v_data->>'version';
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_old_version,'publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_NOT_READY'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: image readiness'; END IF;
  -- Convert the existing stock to an enabled variant using the previous phase RPC.
  PERFORM public.admin_save_product_variant(v_id,public.admin_get_product_inventory(v_id)->>'version',
    NULL,NULL,'{"colour":"Red"}','#FF0000',NULL,100000,NULL,20,true,true);
  v_data:=public.admin_get_product_inventory(v_id);
  v_variant:=(v_data->'variants'->0->>'id')::uuid;
  v_variant_sku:=v_data->'variants'->0->>'sku';
  EXECUTE 'RESET ROLE';
  -- Mimic the original seed: a variant product retains an unused parent count.
  -- This changes the temporary fixture only, never an existing catalogue row.
  UPDATE public.products SET stock_quantity=999 WHERE id=v_id;
  -- Legacy image metadata fixture only. No network or Storage calls.
  INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
    VALUES(v_id,'https://cdn.dummyjson.com/product-images/fixture/1.webp','Temporary image',true,0),
      (v_other,'https://cdn.dummyjson.com/product-images/fixture/2.webp','Temporary image',true,0);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->'checks'->>'pricing' IS DISTINCT FROM 'true'
    OR v_data->'pricingIssues' IS DISTINCT FROM '[]'::jsonb
    OR v_data->>'available' IS DISTINCT FROM '20'
  THEN RAISE EXCEPTION 'FAIL: legacy parent quantity must not block readiness or inflate variant stock'; END IF;
  v_version:=v_data->>'version';
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_old_version,'publish');
  EXCEPTION WHEN serialization_failure THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_STALE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: stale token after product changes'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_version,'restore');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_TRANSITION'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: invalid transition'; END IF;

  EXECUTE 'RESET ROLE';
  INSERT INTO public.product_variants(product_id,sku,options,size_system,price,stock_quantity,is_active)
    VALUES(v_id,'VERIFY-'||upper(replace(gen_random_uuid()::text,'-','')),'{"size":"42"}','EU',100000,0,true)
    RETURNING id INTO v_probe;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->'checks'->>'pricing' IS DISTINCT FROM 'false'
    OR v_data->'pricingIssues' IS DISTINCT FROM '["incompatible_variant_attributes"]'::jsonb
  THEN RAISE EXCEPTION 'FAIL: mismatched legacy attributes'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_NOT_READY'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: mismatched legacy attributes publish'; END IF;
  EXECUTE 'RESET ROLE';
  -- Case-insensitive duplicates must remain blocked; this is a fixture only.
  UPDATE public.product_variants SET options='{"colour":"red"}',size_system=NULL WHERE id=v_probe;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->'checks'->>'pricing' IS DISTINCT FROM 'false'
    OR v_data->'pricingIssues' IS DISTINCT FROM '["duplicate_variant_options"]'::jsonb
  THEN RAISE EXCEPTION 'FAIL: duplicate legacy options'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_NOT_READY'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: duplicate legacy options publish'; END IF;
  EXECUTE 'RESET ROLE';
  -- Remove only the synthetic probe; the whole transaction rolls back below.
  DELETE FROM public.product_variants WHERE id=v_probe AND product_id=v_id;
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- No enabled variants is not publishable; product may still be an out-of-stock simple product.
  PERFORM public.admin_save_product_variant(v_id,public.admin_get_product_inventory(v_id)->>'version',
    v_variant,NULL,'{"colour":"Red"}','#FF0000',NULL,100000,NULL,20,false,false);
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->'checks'->>'pricing' IS DISTINCT FROM 'false'
    OR v_data->'pricingIssues' IS DISTINCT FROM '["no_enabled_variants"]'::jsonb
  THEN RAISE EXCEPTION 'FAIL: disabled variants'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_NOT_READY'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: no enabled variants publish'; END IF;
  PERFORM public.admin_save_product_variant(v_id,public.admin_get_product_inventory(v_id)->>'version',
    v_variant,NULL,'{"colour":"Red"}','#FF0000',NULL,100000,NULL,20,true,false);
  EXECUTE 'RESET ROLE';
  UPDATE public.categories SET is_active=false WHERE id=v_category;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->'checks'->>'category' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'FAIL: inactive category readiness'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_NOT_READY'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: inactive category publish'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.categories SET is_active=true WHERE id=v_category;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_change_product_status(v_id,public.admin_get_product_publication(v_id)->>'version','publish');
  IF v_data->>'status' IS DISTINCT FROM 'active' OR v_data->>'available' IS DISTINCT FROM '20'
    OR v_data->'checks' IS DISTINCT FROM '{"details":true,"category":true,"image":true,"pricing":true}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: publish result'; END IF;
  v_data:=public.admin_change_product_status(v_other,public.admin_get_product_publication(v_other)->>'version','publish');
  IF v_data->>'status' IS DISTINCT FROM 'active' OR v_data->>'available' IS DISTINCT FROM '0'
  THEN RAISE EXCEPTION 'FAIL: out of stock product publication'; END IF;
  EXECUTE 'RESET ROLE';

  EXECUTE 'SET LOCAL ROLE anon';
  IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=v_id)
    OR NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=v_variant)
    OR NOT EXISTS(SELECT 1 FROM public.product_images WHERE product_id=v_id)
  THEN RAISE EXCEPTION 'FAIL: published storefront visibility'; END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.orders(checkout_key,user_id,contact_email,recipient_name,phone,address_line1,city,state,shipping_method_name,subtotal_kobo,shipping_kobo)
    VALUES(gen_random_uuid(),v_customer,'publication-verify@example.com','Test customer','08000000000','Test address','Lagos','Lagos','Test delivery',100000,0)
    RETURNING id INTO v_order;
  INSERT INTO public.order_items(order_id,product_id,variant_id,product_name,sku,variant_options,unit_price_kobo,quantity)
    VALUES(v_order,v_id,v_variant,'Publication fixture',v_variant_sku,'{"colour":"Red"}',100000,1) RETURNING id INTO v_item;
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at)
    VALUES(v_item,1,'held',clock_timestamp()+interval '15 minutes');

  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_publication(v_id);
  IF v_data->>'held' IS DISTINCT FROM '1' OR v_data->>'available' IS DISTINCT FROM '19' THEN RAISE EXCEPTION 'FAIL: hold snapshot'; END IF;
  FOREACH v_signature IN ARRAY ARRAY['unpublish','archive'] LOOP
    v_denied:=false;
    BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version',v_signature);
    EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_HELD'; END;
    IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: hold protection %',v_signature; END IF;
  END LOOP;
  EXECUTE 'RESET ROLE';
  UPDATE public.inventory_reservations SET status='released' WHERE order_item_id=v_item;
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_data:=public.admin_change_product_status(v_id,public.admin_get_product_publication(v_id)->>'version','unpublish');
  IF v_data->>'status' IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'FAIL: unpublish'; END IF;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE anon';
  IF EXISTS(SELECT 1 FROM public.products WHERE id=v_id)
    OR EXISTS(SELECT 1 FROM public.product_variants WHERE id=v_variant)
    OR EXISTS(SELECT 1 FROM public.product_images WHERE product_id=v_id)
    OR EXISTS(SELECT 1 FROM public.checkout_available_stock(ARRAY[v_id]))
  THEN RAISE EXCEPTION 'FAIL: hidden product visibility'; END IF;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_change_product_status(v_id,public.admin_get_product_publication(v_id)->>'version','archive');
  IF v_data->>'status' IS DISTINCT FROM 'archived' THEN RAISE EXCEPTION 'FAIL: archive'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','publish');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_TRANSITION'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: archived direct publish'; END IF;
  v_data:=public.admin_change_product_status(v_id,v_data->>'version','restore');
  IF v_data->>'status' IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'FAIL: restore'; END IF;
  v_data:=public.admin_change_product_status(v_id,v_data->>'version','publish');
  IF v_data->>'status' IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'FAIL: republish'; END IF;
  v_data:=public.admin_change_product_status(v_id,v_data->>'version','archive');
  IF v_data->>'status' IS DISTINCT FROM 'archived' THEN RAISE EXCEPTION 'FAIL: archive active'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT stock_quantity FROM public.products WHERE id=v_id) IS DISTINCT FROM 999
    OR (SELECT sku FROM public.products WHERE id=v_id) IS DISTINCT FROM v_sku
    OR NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=v_variant AND sku=v_variant_sku AND stock_quantity=20 AND price=100000)
    OR NOT EXISTS(SELECT 1 FROM public.order_items WHERE id=v_item AND unit_price_kobo=100000 AND sku=v_variant_sku AND quantity=1)
    OR NOT EXISTS(SELECT 1 FROM public.inventory_reservations WHERE order_item_id=v_item AND status='released' AND quantity=1)
    OR NOT EXISTS(SELECT 1 FROM public.product_images WHERE product_id=v_id)
  THEN RAISE EXCEPTION 'FAIL: catalogue/order preservation'; END IF;
  FOREACH v_signature IN ARRAY ARRAY['publish','unpublish','archive','restore'] LOOP
    IF NOT EXISTS(SELECT 1 FROM novamart_admin.audit_log WHERE actor_id=v_admin AND event='product_'||v_signature||':'||v_id::text)
    THEN RAISE EXCEPTION 'FAIL: audit event %',v_signature; END IF;
  END LOOP;
  -- Ordinary customer cannot access either admin RPC, even with a known ID/token.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_denied:=false;
  BEGIN PERFORM public.admin_get_product_publication(v_id);
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_DENIED'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: customer read'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_status(v_id,v_data->>'version','restore');
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=SQLERRM='ADMIN_PUBLICATION_DENIED'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: customer write'; END IF;
  EXECUTE 'RESET ROLE';
END;
$test$;
SELECT 'PASS - legacy variant stock readiness, specific blockers, publication transitions, holds, RLS, preserved stock and audit; fixtures rolled back' AS result;
ROLLBACK;
