-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Development only. Run all statements together with app/ngrok stopped.
-- Fixtures, temporary reservations and audit events roll back; no payment calls.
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
  v_second uuid;
  v_order uuid;
  v_item uuid;
  v_data jsonb;
  v_version text;
  v_code text:='VERIFY-'||upper(replace(gen_random_uuid()::text,'-',''));
  v_denied boolean;
  v_red_sku text;
  v_black_sku text;
BEGIN
  IF NOT has_function_privilege('authenticated','public.admin_get_product_inventory(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_save_product_pricing(uuid,text,integer,integer,integer,integer)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)','EXECUTE')
    OR has_function_privilege('anon','public.admin_get_product_inventory(uuid)','EXECUTE')
    OR has_function_privilege('service_role','public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)','EXECUTE')
    OR has_table_privilege('authenticated','public.product_variants','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: grants'; END IF;
  SELECT m.user_id INTO v_admin FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT id INTO v_category FROM public.categories WHERE is_active LIMIT 1;
  IF v_admin IS NULL OR v_customer IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION 'Verification requires a verified super administrator, ordinary customer and active category.';
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_data:=public.admin_create_product_draft('Pricing verification',NULL,lower(v_code),v_category,NULL,NULL,NULL,'Temporary fixture',2500000,NULL,20,5);
  v_id:=(v_data->>'id')::uuid;
  v_data:=public.admin_create_product_draft('Other verification',NULL,lower(v_code)||'-other',v_category,NULL,NULL,NULL,'Temporary fixture',100000,NULL,2,1);
  v_other:=(v_data->>'id')::uuid;
  v_data:=public.admin_get_product_inventory(v_id);
  v_version:=v_data->>'version';
  IF v_data->>'canConvert'<>'true' OR v_data->>'stock'<>'20' THEN RAISE EXCEPTION 'FAIL: draft snapshot'; END IF;
  IF NOT public.admin_save_product_pricing(v_id,v_version,2500001,3000000,20,4) THEN RAISE EXCEPTION 'FAIL: base pricing'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_pricing(v_id,v_version,1,NULL,20,4);
  EXCEPTION WHEN serialization_failure THEN v_denied:=SQLERRM='ADMIN_INVENTORY_STALE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: stale write'; END IF;
  v_data:=public.admin_get_product_inventory(v_id); v_version:=v_data->>'version';
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,NULL,v_code,'{"colour":"Red"}',NULL,NULL,2500001,NULL,20,true,true);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_SKU_AUTOMATIC'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: duplicate base SKU'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,NULL,NULL,'{"colour":"Red"}',NULL,NULL,2500001,NULL,19,true,true);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_INVENTORY_CONVERSION'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: conversion stock transfer'; END IF;
  PERFORM public.admin_save_product_variant(v_id,v_version,NULL,NULL,'{"colour":"Red"}','#ff0000',NULL,2500001,3000000,20,true,true);
  v_data:=public.admin_get_product_inventory(v_id); v_version:=v_data->>'version'; v_variant:=(v_data->'variants'->0->>'id')::uuid; v_red_sku:=v_data->'variants'->0->>'sku';
  IF v_data->>'hasVariants'<>'true' OR v_data->>'stock'<>'0' OR v_data->'variants'->0->>'stock'<>'20' OR v_data->>'status'<>'draft'
  THEN RAISE EXCEPTION 'FAIL: conversion result'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,NULL,NULL,'{"colour":"red"}',NULL,NULL,2500001,NULL,1,true,false);
  EXCEPTION WHEN unique_violation THEN v_denied:=SQLERRM='ADMIN_VARIANT_DUPLICATE_OPTIONS'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: case-insensitive duplicate option'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,NULL,NULL,'{"size":"M"}',NULL,'INT',2500001,NULL,1,true,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_VARIANT_DIMENSIONS'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: incompatible option dimensions'; END IF;
  PERFORM public.admin_save_product_variant(v_id,v_version,NULL,NULL,'{"colour":"Black"}','#000000',NULL,2700000,NULL,5,true,false);
  v_data:=public.admin_get_product_inventory(v_id);
  v_version:=v_data->>'version'; v_second:=(v_data->'variants'->1->>'id')::uuid; v_black_sku:=v_data->'variants'->1->>'sku';
  IF jsonb_array_length(v_data->'variants')<>2 OR v_red_sku !~ '^NM-V[0-9]{6,19}$' OR v_black_sku !~ '^NM-V[0-9]{6,19}$' OR v_red_sku=v_black_sku THEN RAISE EXCEPTION 'FAIL: second option'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_other,public.admin_get_product_inventory(v_other)->>'version',v_variant,NULL,'{"colour":"Red"}','#ff0000',NULL,2500001,NULL,20,true,false);
  EXCEPTION WHEN invalid_parameter_value OR no_data_found THEN v_denied:=true; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: cross-product edit'; END IF;
  EXECUTE 'RESET ROLE';
  -- Deliberately create a synthetic checkout hold as the SQL operator only.
  INSERT INTO public.orders(checkout_key,user_id,contact_email,recipient_name,phone,address_line1,city,state,shipping_method_name,subtotal_kobo,shipping_kobo)
    VALUES(gen_random_uuid(),v_customer,'variant-verify@example.com','Test customer','08000000000','Test address','Lagos','Lagos','Test delivery',7500003,0)
    RETURNING id INTO v_order;
  INSERT INTO public.order_items(order_id,product_id,variant_id,product_name,sku,variant_options,unit_price_kobo,quantity)
    VALUES(v_order,v_id,v_variant,'Pricing verification',v_red_sku,'{"colour":"Red"}',2500001,3) RETURNING id INTO v_item;
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at)
    VALUES(v_item,3,'held',clock_timestamp()+interval '15 minutes');
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_data:=public.admin_get_product_inventory(v_id); v_version:=v_data->>'version';
  IF NOT v_data->'variantHolds' @> jsonb_build_array(jsonb_build_object('id',v_variant,'held',3)) THEN RAISE EXCEPTION 'FAIL: active reservation'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,v_variant,NULL,'{"colour":"Red"}','#ff0000',NULL,2600000,NULL,2,true,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_INVENTORY_HELD'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: reserved stock reduction'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,v_variant,NULL,'{"colour":"Red"}','#ff0000',NULL,2600000,NULL,20,false,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_INVENTORY_HELD'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: reserved option disabling'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,v_variant,NULL,'{"colour":"Crimson"}','#ff0000',NULL,2600000,NULL,20,true,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_VARIANT_IDENTITY_LOCKED'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: order identity lock'; END IF;
  PERFORM public.admin_save_product_variant(v_id,v_version,v_variant,NULL,'{"colour":"Red"}','#ff0000',NULL,2600000,NULL,20,true,false);
  EXECUTE 'RESET ROLE';
  IF (SELECT unit_price_kobo FROM public.order_items WHERE id=v_item)<>2500001 THEN RAISE EXCEPTION 'FAIL: historical order price changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM novamart_admin.audit_log WHERE actor_id=v_admin AND event='product_variant_updated:'||v_variant::text)
    OR NOT EXISTS (SELECT 1 FROM novamart_admin.audit_log WHERE actor_id=v_admin AND event='product_pricing_updated:'||v_id::text)
  THEN RAISE EXCEPTION 'FAIL: audit events'; END IF;
  -- Test published last-active guard independently of later publication workflow.
  UPDATE public.inventory_reservations SET status='released' WHERE order_item_id=v_item;
  UPDATE public.products SET status='active' WHERE id=v_id;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_version:=public.admin_get_product_inventory(v_id)->>'version';
  PERFORM public.admin_save_product_variant(v_id,v_version,v_second,NULL,'{"colour":"Black"}','#000000',NULL,2700000,NULL,5,false,false);
  v_version:=public.admin_get_product_inventory(v_id)->>'version';
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_version,v_variant,NULL,'{"colour":"Red"}','#ff0000',NULL,2600000,NULL,20,false,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_VARIANT_LAST_ACTIVE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: last active option'; END IF;
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_denied:=false;
  BEGIN PERFORM public.admin_get_product_inventory(v_id);
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=SQLERRM='ADMIN_INVENTORY_DENIED'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: customer read'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_pricing(v_id,v_version,NULL,NULL,NULL,1);
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=SQLERRM='ADMIN_INVENTORY_DENIED'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: customer write'; END IF;
  EXECUTE 'RESET ROLE';
END;
$test$;
ROLLBACK;
SELECT 'PASS - Phase 7.4.5 pricing, variants, stale writes, reservations, order snapshots, grants and audit; fixtures rolled back' AS result;
