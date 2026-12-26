-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Phase 7.4.3 development verification, updated for immutable SKUs in 7.4.5.1. Run ALL of this script after migration.
-- Requires a verified active super administrator, verified ordinary customer
-- and active category. Every fixture and audit event is rolled back.
BEGIN;
DO $test$
DECLARE
  v_super uuid;
  v_customer uuid;
  v_category uuid;
  v_subcategory uuid;
  v_roles jsonb;
  v_role jsonb;
  v_allowed boolean;
  v_denied boolean;
  v_product uuid;
  v_other uuid;
  v_missing uuid := gen_random_uuid();
  v_sku text := 'EDIT-VERIFY-'||upper(replace(gen_random_uuid()::text,'-',''));
  v_slug text;
  v_snapshot jsonb;
  v_result jsonb;
  v_version text;
  v_new_version text;
  v_status text;
  v_count bigint;
  v_variant uuid;
  v_image uuid;
  v_bad_case integer;
  v_bad_sku text;
  v_bad_slug text;
  v_bad_cat uuid;
  v_bad_sub uuid;
  v_bad_version text;
  v_bad_name text;
  v_expected_error text;
BEGIN
  IF NOT has_function_privilege('authenticated','public.admin_get_product_for_edit(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.admin_get_product_for_edit(uuid)','EXECUTE')
    OR has_function_privilege('service_role','public.admin_get_product_for_edit(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)','EXECUTE')
    OR has_function_privilege('service_role','public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)','EXECUTE')
    OR has_table_privilege('authenticated','public.products','INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon','public.products','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: edit grants'; END IF;

  SELECT m.user_id INTO v_super FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT c.id INTO v_category FROM public.categories c WHERE c.is_active ORDER BY c.sort_order,c.id LIMIT 1;
  IF v_super IS NULL OR v_customer IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION 'Verification needs a verified active super administrator, verified ordinary customer and an active category.';
  END IF;
  SELECT s.id INTO v_subcategory FROM public.subcategories s WHERE s.category_id=v_category AND s.is_active LIMIT 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.user_id,'role',x.role)),'[]'::jsonb) INTO v_roles
    FROM (SELECT DISTINCT ON (m.role) m.user_id,m.role FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
      WHERE m.active AND u.email_confirmed_at IS NOT NULL ORDER BY m.role,m.user_id) x;
  v_roles:=v_roles||jsonb_build_array(jsonb_build_object('id',v_customer,'role','customer'));
  SELECT count(*) INTO v_count FROM public.products;
  v_slug:=lower(v_sku);

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_super::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_super,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_result:=public.admin_create_product_draft('Edit verification draft',NULL,v_slug,v_category,v_subcategory,
    'Verification','Original summary','Original description',125001,150000,9,2);
  v_product:=(v_result->>'id')::uuid;
  v_sku:=v_result->>'sku';
  v_result:=public.admin_create_product_draft('Other verification draft',NULL,v_slug||'-other',v_category,NULL,
    NULL,NULL,'Temporary other product',100,NULL,0,5);
  v_other:=(v_result->>'id')::uuid;

  -- Add temporary protected fields/images/variants as the trusted test operator.
  EXECUTE 'RESET ROLE';
  UPDATE public.products SET has_variants=true,is_featured=true,specifications='{"test":"preserve"}'::jsonb WHERE id=v_product;
  INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
    VALUES(v_product,'https://example.invalid/verify-image.webp','Verification image',true,0) RETURNING id INTO v_image;
  INSERT INTO public.product_variants(product_id,sku,options,price,stock_quantity,is_active)
    VALUES(v_product,v_sku||'-VARIANT','{"colour":"Blue"}'::jsonb,125001,4,true) RETURNING id INTO v_variant;

  EXECUTE 'SET LOCAL ROLE authenticated';
  v_snapshot:=public.admin_get_product_for_edit(v_product);
  v_version:=v_snapshot->>'version';
  IF v_version IS NULL OR (v_snapshot->>'id')::uuid IS DISTINCT FROM v_product
    OR v_snapshot->>'name' IS DISTINCT FROM 'Edit verification draft'
    OR v_snapshot->>'sku' IS DISTINCT FROM v_sku
    OR v_snapshot->>'status' IS DISTINCT FROM 'draft'
    OR v_snapshot-ARRAY['id','status','version','name','sku','slug','category','subcategory','brand','shortDescription','description']<>'{}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: edit read projection'; END IF;
  IF public.admin_get_product_for_edit(v_missing) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: missing product read'; END IF;

  v_result:=public.admin_update_product_info(v_product,v_version,'Updated verification draft',NULL,
    upper(v_slug)||'-UPDATED',v_category,NULL,'Updated brand',NULL,'Updated description');
  IF v_result->>'status' IS DISTINCT FROM 'draft' OR v_result->>'name' IS DISTINCT FROM 'Updated verification draft'
    OR v_result->>'slug' IS DISTINCT FROM v_slug||'-updated' OR v_result->>'sku' IS DISTINCT FROM v_sku
    OR (v_result->>'id')::uuid IS DISTINCT FROM v_product
    OR v_result-ARRAY['id','name','sku','slug','status']<>'{}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: edit response'; END IF;
  v_snapshot:=public.admin_get_product_for_edit(v_product);
  v_new_version:=v_snapshot->>'version';
  IF v_new_version IS NULL OR v_new_version=v_version OR v_snapshot->>'brand' IS DISTINCT FROM 'Updated brand'
    OR v_snapshot->>'shortDescription' IS NOT NULL OR v_snapshot->>'subcategory' IS NOT NULL
  THEN RAISE EXCEPTION 'FAIL: updated read'; END IF;

  -- Each invalid mutation must fail with the intended safe error and no write.
  FOR v_bad_case IN 1..7 LOOP
    v_bad_sku:=v_sku; v_bad_slug:=v_slug||'-updated';
    v_bad_cat:=v_category; v_bad_sub:=NULL; v_bad_version:=v_new_version; v_bad_name:='Should not be saved';
    CASE v_bad_case
      WHEN 1 THEN v_bad_version:=v_version; v_expected_error:='ADMIN_PRODUCT_EDIT_CONFLICT';
      WHEN 2 THEN v_bad_sku:=lower(v_sku)||'-other'; v_expected_error:='ADMIN_SKU_IMMUTABLE';
      WHEN 3 THEN v_bad_slug:=upper(v_slug)||'-OTHER'; v_expected_error:='ADMIN_PRODUCT_DUPLICATE_SLUG';
      WHEN 4 THEN v_bad_sku:=lower(v_sku)||'-variant'; v_expected_error:='ADMIN_SKU_IMMUTABLE';
      WHEN 5 THEN v_bad_cat:=gen_random_uuid(); v_expected_error:='ADMIN_PRODUCT_INVALID_CATEGORY';
      WHEN 6 THEN v_bad_sub:=gen_random_uuid(); v_expected_error:='ADMIN_PRODUCT_INVALID_SUBCATEGORY';
      WHEN 7 THEN v_bad_name:=' '; v_expected_error:='ADMIN_PRODUCT_INVALID_INPUT';
    END CASE;
    v_denied:=false;
    BEGIN
      PERFORM public.admin_update_product_info(v_product,v_bad_version,v_bad_name,v_bad_sku,v_bad_slug,
        v_bad_cat,v_bad_sub,'Updated brand',NULL,'Updated description');
    EXCEPTION WHEN raise_exception OR unique_violation OR invalid_parameter_value THEN
      v_denied:=SQLERRM=v_expected_error;
    END;
    IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: edit validation case %',v_bad_case; END IF;
  END LOOP;

  v_denied:=false;
  BEGIN
    PERFORM public.admin_update_product_info(v_missing,v_new_version,'Missing product',v_sku,v_slug,v_category,NULL,NULL,NULL,'Missing');
  EXCEPTION WHEN no_data_found THEN v_denied:=SQLERRM='ADMIN_PRODUCT_NOT_FOUND';
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: missing product edit'; END IF;

  -- Allowed existing roles can read and save an unchanged snapshot; denied roles
  -- (including an ordinary customer) fail even when given a valid product ID/token.
  FOR v_role IN SELECT value FROM jsonb_array_elements(v_roles) LOOP
    PERFORM set_config('request.jwt.claim.sub',v_role->>'id',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_role->>'id','role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    v_allowed:=(v_role->>'role') IN ('super_admin','store_admin','product_manager');
    v_denied:=false;
    BEGIN PERFORM public.admin_get_product_for_edit(v_product); EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
    IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: edit read role %',v_role->>'role'; END IF;
    v_denied:=false;
    BEGIN
      PERFORM public.admin_update_product_info(v_product,v_new_version,'Updated verification draft',v_sku,v_slug||'-updated',
        v_category,NULL,'Updated brand',NULL,'Updated description');
    EXCEPTION WHEN insufficient_privilege THEN v_denied:=true;
    END;
    IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: edit write role %',v_role->>'role'; END IF;
  END LOOP;

  -- Draft remains private for both authenticated customers and guests.
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  IF EXISTS (SELECT 1 FROM public.products WHERE id=v_product) THEN RAISE EXCEPTION 'FAIL: draft visible to customer'; END IF;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  IF EXISTS (SELECT 1 FROM public.products WHERE id=v_product) THEN RAISE EXCEPTION 'FAIL: draft visible to guest'; END IF;
  EXECUTE 'RESET ROLE';

  IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id=v_product
    AND p.name='Updated verification draft' AND p.sku=v_sku AND p.slug=v_slug||'-updated'
    AND p.status='draft' AND p.price=125001 AND p.compare_at_price=150000 AND p.currency='NGN'
    AND p.stock_quantity=9 AND p.low_stock_threshold=2 AND p.has_variants AND p.is_featured AND NOT p.is_new_arrival
    AND p.specifications='{"test":"preserve"}'::jsonb AND p.category_id=v_category AND p.subcategory_id IS NULL
    AND p.brand='Updated brand' AND p.short_description IS NULL AND p.description='Updated description')
  THEN RAISE EXCEPTION 'FAIL: metadata or protected product fields'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.product_images WHERE id=v_image AND product_id=v_product AND is_primary)
    OR NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=v_variant AND product_id=v_product AND stock_quantity=4 AND price=125001)
  THEN RAISE EXCEPTION 'FAIL: image or variant changed'; END IF;
  IF (SELECT count(*) FROM novamart_admin.audit_log WHERE event='product_info_updated:'||v_product::text)<>1
    OR NOT EXISTS(SELECT 1 FROM novamart_admin.audit_log WHERE event='product_info_updated:'||v_product::text AND actor_id=v_super)
  THEN RAISE EXCEPTION 'FAIL: audit or no-change submission'; END IF;

  -- Test active and archived status preservation on our isolated temporary fixture.
  FOREACH v_status IN ARRAY ARRAY['active','archived'] LOOP
    UPDATE public.products SET status=v_status WHERE id=v_other;
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claim.sub',v_super::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_super,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    v_snapshot:=public.admin_get_product_for_edit(v_other);
    v_result:=public.admin_update_product_info(v_other,v_snapshot->>'version','Status check '||v_status,
      NULL,v_slug||'-other',v_category,NULL,NULL,NULL,'Status preserved');
    IF v_result->>'status' IS DISTINCT FROM v_status THEN RAISE EXCEPTION 'FAIL: % status response',v_status; END IF;
    EXECUTE 'RESET ROLE';
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=v_other AND status=v_status AND name='Status check '||v_status)
    THEN RAISE EXCEPTION 'FAIL: % status changed',v_status; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.products)<>v_count+2 THEN RAISE EXCEPTION 'FAIL: unexpected product writes'; END IF;
  RAISE NOTICE 'PASS: product edit, stale snapshot rejection, duplicates, category checks, role isolation, unchanged prices/stock/images/variants/status and audit. All fixtures will roll back.';
END;
$test$;
ROLLBACK;
