-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Phase 7.4.4 database verification. Run the entire script in development.
-- Temporary products, external-URL metadata fixtures, reservations and audit
-- events roll back. This script NEVER inserts/deletes storage.objects or uploads
-- real bytes. Complete Storage API upload/download/delete checks in the browser.
BEGIN;
DO $test$
DECLARE
  v_super uuid;
  v_customer uuid;
  v_category uuid;
  v_product uuid;
  v_other uuid;
  v_ids uuid[]:=ARRAY[]::uuid[];
  v_other_image uuid;
  v_image uuid;
  v_roles jsonb;
  v_role jsonb;
  v_allowed boolean;
  v_denied boolean;
  v_count bigint;
  v_result jsonb;
  v_version text;
  v_previous_version text;
  v_path text;
  v_invalid_path text;
  v_sku text:='IMG-VERIFY-'||upper(replace(gen_random_uuid()::text,'-',''));
  v_index integer;
  v_signature text;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='novamart-product-images' AND public=false
    AND file_size_limit=3145728
    AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]
    AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp']::text[])
  THEN RAISE EXCEPTION 'FAIL: private image bucket'; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname IN (
    'novamart_images_admin_insert','novamart_images_admin_read','novamart_images_admin_delete','novamart_images_published_read',
    'novamart_images_anon_read_guard','novamart_images_auth_read_guard','novamart_images_auth_insert_guard',
    'novamart_images_auth_delete_guard','novamart_images_anon_insert_guard','novamart_images_anon_delete_guard','novamart_images_immutable_guard'))<>11
  THEN RAISE EXCEPTION 'FAIL: required Storage policies'; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname LIKE 'novamart_images_%guard' AND permissive='RESTRICTIVE')<>7
  THEN RAISE EXCEPTION 'FAIL: restrictive Storage guards'; END IF;
  FOREACH v_signature IN ARRAY ARRAY[
    'public.admin_image_object_allowed(text,text)','public.admin_get_product_images(uuid)',
    'public.admin_reserve_product_image(uuid,text,text,uuid)','public.admin_attach_product_image(uuid,text,text)',
    'public.admin_cancel_product_image(text)','public.admin_change_product_image(uuid,text,uuid,text,text)',
    'public.admin_retired_product_images(uuid)'
  ] LOOP
    IF NOT has_function_privilege('authenticated',v_signature,'EXECUTE')
      OR has_function_privilege('anon',v_signature,'EXECUTE')
      OR has_function_privilege('service_role',v_signature,'EXECUTE')
    THEN RAISE EXCEPTION 'FAIL: function grants %',v_signature; END IF;
  END LOOP;
  IF has_table_privilege('authenticated','public.product_images','INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon','public.product_images','INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','novamart_admin.product_image_objects','SELECT,INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: direct table grants'; END IF;

  SELECT m.user_id INTO v_super FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT c.id INTO v_category FROM public.categories c WHERE c.is_active ORDER BY c.sort_order,c.id LIMIT 1;
  IF v_super IS NULL OR v_customer IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION 'Verification needs an active verified super administrator, verified ordinary customer and active category.';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.user_id,'role',x.role)),'[]'::jsonb) INTO v_roles
  FROM (SELECT DISTINCT ON(m.role) m.user_id,m.role FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
      WHERE m.active AND u.email_confirmed_at IS NOT NULL ORDER BY m.role,m.user_id) x;
  v_roles:=v_roles||jsonb_build_array(jsonb_build_object('id',v_customer,'role','customer'));
  SELECT count(*) INTO v_count FROM public.products;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_super::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_super,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_result:=public.admin_create_product_draft('Image verification draft',NULL,lower(v_sku),v_category,NULL,NULL,NULL,'Temporary',125001,150000,9,2);
  v_product:=(v_result->>'id')::uuid;
  v_result:=public.admin_create_product_draft('Other image verification draft',NULL,lower(v_sku)||'-other',v_category,NULL,NULL,NULL,'Temporary other',100,NULL,0,5);
  v_other:=(v_result->>'id')::uuid;
  v_result:=public.admin_get_product_images(v_product);
  v_version:=v_result->>'version';
  IF v_version IS NULL OR v_result->>'status' IS DISTINCT FROM 'draft' OR v_result->'images'<>'[]'::jsonb
    OR v_result-ARRAY['id','name','status','version','images','cleanupCount']<>'{}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: empty gallery response'; END IF;

  -- Reserving an object does not expose it or create an image row.
  v_path:=public.admin_reserve_product_image(v_product,v_version,'webp',NULL);
  IF NOT public.admin_image_object_allowed(v_path,'insert') OR NOT public.admin_image_object_allowed(v_path,'read')
    OR public.admin_image_object_allowed(v_path,'delete') OR public.admin_image_object_allowed(v_path,'unknown')
    OR v_path NOT LIKE v_product::text||'/%'
  THEN RAISE EXCEPTION 'FAIL: pending object permissions'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_attach_product_image(v_product,v_path,'No bytes uploaded');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_IMAGE_UPLOAD_MISSING'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: attached missing Storage object'; END IF;
  v_denied:=public.admin_cancel_product_image(v_path);
  IF NOT v_denied OR public.admin_image_object_allowed(v_path,'insert')
    OR NOT public.admin_image_object_allowed(v_path,'delete')
  THEN RAISE EXCEPTION 'FAIL: reservation cancellation'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_attach_product_image(v_product,v_path,'Retired object');
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_IMAGE_RESERVATION_INVALID'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: retired path can be reattached'; END IF;

  -- Expire one reserved path without inserting an actual Storage object.
  v_path:=public.admin_reserve_product_image(v_product,v_version,'png',NULL);
  EXECUTE 'RESET ROLE';
  UPDATE novamart_admin.product_image_objects SET expires_at=statement_timestamp()-interval '1 minute' WHERE path=v_path;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_image_object_allowed(v_path,'insert') THEN RAISE EXCEPTION 'FAIL: expired reservation can upload'; END IF;
  PERFORM public.admin_retired_product_images(v_product);
  IF NOT public.admin_image_object_allowed(v_path,'delete') THEN RAISE EXCEPTION 'FAIL: expired reservation not retired'; END IF;

  v_denied:=false;
  BEGIN PERFORM public.admin_reserve_product_image(v_product,v_version,'svg',NULL);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_IMAGE_INVALID_INPUT'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: unsupported image format'; END IF;
  v_invalid_path:=v_product::text||'/'||gen_random_uuid()::text||'.jpg';
  IF public.admin_image_object_allowed(v_invalid_path,'insert') OR public.admin_image_object_allowed(v_invalid_path,'delete') THEN
    RAISE EXCEPTION 'FAIL: arbitrary object path';
  END IF;

  -- Create only temporary catalogue metadata fixtures as trusted operator.
  EXECUTE 'RESET ROLE';
  FOR v_index IN 0..7 LOOP
    INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
      VALUES(v_product,'https://cdn.dummyjson.com/product-images/verify/'||v_index::text||'.webp','Fixture '||v_index::text,v_index=0,v_index)
      RETURNING id INTO v_image;
    v_ids:=array_append(v_ids,v_image);
  END LOOP;
  INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
    VALUES(v_other,'https://cdn.dummyjson.com/product-images/verify/other.webp','Other fixture',true,0) RETURNING id INTO v_other_image;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_result:=public.admin_get_product_images(v_product);
  v_version:=v_result->>'version';
  IF jsonb_array_length(v_result->'images')<>8 OR (v_result->'images'->0->>'id')::uuid IS DISTINCT FROM v_ids[1] THEN
    RAISE EXCEPTION 'FAIL: gallery projection';
  END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_reserve_product_image(v_product,v_version,'jpg',NULL);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_IMAGE_LIMIT'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: image count limit'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_reserve_product_image(v_product,v_version,'jpg',v_other_image);
  EXCEPTION WHEN no_data_found THEN v_denied:=SQLERRM='ADMIN_IMAGE_NOT_FOUND'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: cross-product replacement'; END IF;
  v_path:=public.admin_reserve_product_image(v_product,v_version,'jpg',v_ids[1]);
  IF NOT public.admin_image_object_allowed(v_path,'insert') THEN RAISE EXCEPTION 'FAIL: full gallery replacement reservation'; END IF;
  PERFORM public.admin_cancel_product_image(v_path);

  v_previous_version:=v_version;
  PERFORM public.admin_change_product_image(v_product,v_version,v_ids[2],'primary',NULL);
  v_result:=public.admin_get_product_images(v_product);
  v_version:=v_result->>'version';
  IF v_version=v_previous_version OR (v_result->'images'->0->>'id')::uuid IS DISTINCT FROM v_ids[2] THEN
    RAISE EXCEPTION 'FAIL: primary image';
  END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_image(v_product,v_previous_version,v_ids[1],'remove',NULL);
  EXCEPTION WHEN raise_exception THEN v_denied:=SQLERRM='ADMIN_IMAGE_CONFLICT'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: stale gallery changed'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_change_product_image(v_product,v_version,v_other_image,'remove',NULL);
  EXCEPTION WHEN no_data_found THEN v_denied:=SQLERRM='ADMIN_IMAGE_NOT_FOUND'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: cross-product image removal'; END IF;

  PERFORM public.admin_change_product_image(v_product,v_version,v_ids[3],'up',NULL);
  v_result:=public.admin_get_product_images(v_product);
  v_version:=v_result->>'version';
  IF (v_result->'images'->1->>'id')::uuid IS DISTINCT FROM v_ids[3] THEN RAISE EXCEPTION 'FAIL: reorder'; END IF;
  PERFORM public.admin_change_product_image(v_product,v_version,v_ids[3],'alt','Updated image description');
  v_result:=public.admin_get_product_images(v_product); v_version:=v_result->>'version';
  IF v_result->'images'->1->>'alt' IS DISTINCT FROM 'Updated image description' THEN RAISE EXCEPTION 'FAIL: description'; END IF;
  PERFORM public.admin_change_product_image(v_product,v_version,v_ids[2],'remove',NULL);
  v_result:=public.admin_get_product_images(v_product); v_version:=v_result->>'version';
  IF jsonb_array_length(v_result->'images')<>7 OR (v_result->'images'->0->>'id')::uuid IS DISTINCT FROM v_ids[3]
    OR (v_result->'images'->0->>'primary')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'FAIL: primary removal and fallback'; END IF;
  IF public.admin_retired_product_images(v_product)<>'[]'::jsonb THEN RAISE EXCEPTION 'FAIL: unexpected real cleanup objects'; END IF;

  -- Existing roles exercise direct RPC checks without uploading real objects.
  FOR v_role IN SELECT value FROM jsonb_array_elements(v_roles) LOOP
    PERFORM set_config('request.jwt.claim.sub',v_role->>'id',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_role->>'id','role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    v_allowed:=(v_role->>'role') IN ('super_admin','store_admin','product_manager');
    v_denied:=false;
    BEGIN PERFORM public.admin_get_product_images(v_product); EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
    IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: gallery read role %',v_role->>'role'; END IF;
    v_denied:=false;
    BEGIN PERFORM public.admin_change_product_image(v_product,v_version,v_ids[3],'primary',NULL);
    EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
    IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: gallery change role %',v_role->>'role'; END IF;
    IF NOT v_allowed AND (public.admin_image_object_allowed(v_path,'read') OR public.admin_image_object_allowed(v_path,'delete')) THEN
      RAISE EXCEPTION 'FAIL: private object role %',v_role->>'role';
    END IF;
    IF NOT v_allowed THEN
      v_denied:=false;
      BEGIN PERFORM public.admin_reserve_product_image(v_product,v_version,'jpg',NULL);
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
      IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: reserve role %',v_role->>'role'; END IF;
      v_denied:=false;
      BEGIN PERFORM public.admin_attach_product_image(v_product,v_path,'Unauthorized');
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
      IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: attach role %',v_role->>'role'; END IF;
      v_denied:=false;
      BEGIN PERFORM public.admin_cancel_product_image(v_path);
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
      IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: cancel role %',v_role->>'role'; END IF;
      v_denied:=false;
      BEGIN PERFORM public.admin_retired_product_images(v_product);
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
      IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: cleanup role %',v_role->>'role'; END IF;
    END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  IF EXISTS(SELECT 1 FROM public.product_images WHERE product_id=v_product) THEN RAISE EXCEPTION 'FAIL: customer sees draft image metadata'; END IF;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  IF EXISTS(SELECT 1 FROM public.product_images WHERE product_id=v_product) THEN RAISE EXCEPTION 'FAIL: guest sees draft image metadata'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=v_product AND status='draft' AND price=125001 AND compare_at_price=150000
    AND stock_quantity=9 AND low_stock_threshold=2 AND NOT has_variants)
  THEN RAISE EXCEPTION 'FAIL: protected product values'; END IF;
  IF (SELECT count(*) FROM public.products)<>v_count+2 OR NOT EXISTS(SELECT 1 FROM public.product_images WHERE id=v_other_image AND product_id=v_other)
  THEN RAISE EXCEPTION 'FAIL: unexpected changes to another product'; END IF;
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=v_super AND event IN (
    'product_image_primary:'||v_product::text,'product_image_up:'||v_product::text,
    'product_image_alt:'||v_product::text,'product_image_remove:'||v_product::text))<>4
  THEN RAISE EXCEPTION 'FAIL: gallery audit events'; END IF;
  RAISE NOTICE 'PASS: bucket, policies, grants, one-use reservation, missing upload, gallery limit, primary/order/alt/remove, stale and cross-product guards, roles and audit. All database fixtures roll back. Real Storage API tests remain required.';
END;
$test$;
ROLLBACK;
