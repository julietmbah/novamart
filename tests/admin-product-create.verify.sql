-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Phase 7.4.2 database verification, updated for Phase 7.4.5.1 automatic SKUs. Run the complete script in the development
-- SQL Editor after the migration. All verification drafts and audit rows roll back.
BEGIN;
DO $test$
DECLARE
  v_super uuid;
  v_customer uuid;
  v_category uuid;
  v_subcategory uuid;
  v_existing_variant_sku text;
  v_admins jsonb;
  v_member jsonb;
  v_allowed boolean;
  v_denied boolean;
  v_options jsonb;
  v_product jsonb;
  v_created uuid;
  v_sku text := 'VERIFY-'||upper(replace(gen_random_uuid()::text,'-',''));
  v_slug text;
  v_duplicate_found boolean;
  v_expected_count bigint;
  v_role_sku text;
BEGIN
  v_slug:=lower(v_sku);
  IF NOT has_function_privilege('authenticated','public.admin_product_form_options()','EXECUTE')
     OR has_function_privilege('anon','public.admin_product_form_options()','EXECUTE')
     OR has_function_privilege('service_role','public.admin_product_form_options()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)','EXECUTE')
     OR has_function_privilege('anon','public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)','EXECUTE')
     OR has_function_privilege('service_role','public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)','EXECUTE')
     OR has_table_privilege('authenticated','public.products','INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon','public.products','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: product creation grants'; END IF;

  SELECT m.user_id INTO v_super FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
  WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT c.id INTO v_category FROM public.categories c WHERE c.is_active ORDER BY c.sort_order,c.id LIMIT 1;
  IF v_super IS NULL OR v_customer IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION 'Verification needs an active verified super administrator, a verified ordinary customer and an active category.';
  END IF;
  SELECT s.id INTO v_subcategory FROM public.subcategories s WHERE s.category_id=v_category AND s.is_active LIMIT 1;
  SELECT upper(btrim(v.sku)) INTO v_existing_variant_sku FROM public.product_variants v
    WHERE upper(btrim(v.sku)) ~ '^[A-Z0-9][A-Z0-9._-]*$' AND char_length(btrim(v.sku))<=120 LIMIT 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.user_id,'role',x.role)),'[]'::jsonb) INTO v_admins
  FROM (SELECT DISTINCT ON (m.role) m.user_id,m.role FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
        WHERE m.active AND u.email_confirmed_at IS NOT NULL ORDER BY m.role,m.user_id) x;
  SELECT count(*) INTO v_expected_count FROM public.products;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_super::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_super,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();

  v_options:=public.admin_product_form_options();
  IF NOT (v_options->'categories' @> jsonb_build_array(jsonb_build_object('id',v_category)))
    OR (v_subcategory IS NOT NULL AND NOT (v_options->'subcategories' @> jsonb_build_array(jsonb_build_object('id',v_subcategory,'categoryId',v_category))))
    OR v_options - ARRAY['categories','subcategories','brands'] <> '{}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: form options'; END IF;

  v_product:=public.admin_create_product_draft('Verification draft',NULL,upper(v_slug),
    v_category,v_subcategory,'Verification','Short test','Temporary test product',125001,150000,9,2);
  v_created:=(v_product->>'id')::uuid;
  IF v_created IS NULL OR v_product->>'status' IS DISTINCT FROM 'draft'
    OR coalesce(v_product->>'sku','') !~ '^NM-[0-9]{6,19}$' OR v_product->>'slug' IS DISTINCT FROM v_slug
    OR v_product - ARRAY['id','name','sku','slug','status'] <> '{}'::jsonb
  THEN RAISE EXCEPTION 'FAIL: creation result'; END IF;

  v_sku:=v_product->>'sku';
  v_duplicate_found:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Duplicate SKU',lower(v_sku),v_slug||'-sku',
      v_category,NULL,NULL,NULL,'test',100,NULL,0,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_duplicate_found:=SQLERRM='ADMIN_SKU_AUTOMATIC';
  END;
  IF NOT v_duplicate_found THEN RAISE EXCEPTION 'FAIL: duplicate SKU not rejected'; END IF;

  v_duplicate_found:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Duplicate slug',NULL,upper(v_slug),
      v_category,NULL,NULL,NULL,'test',100,NULL,0,5);
  EXCEPTION WHEN unique_violation THEN v_duplicate_found:=SQLERRM='ADMIN_PRODUCT_DUPLICATE_SLUG';
  END;
  IF NOT v_duplicate_found THEN RAISE EXCEPTION 'FAIL: duplicate slug not rejected'; END IF;

  IF v_existing_variant_sku IS NOT NULL THEN
    v_duplicate_found:=false;
    BEGIN
      PERFORM public.admin_create_product_draft('Variant code conflict',v_existing_variant_sku,v_slug||'-variant',
        v_category,NULL,NULL,NULL,'test',100,NULL,0,5);
    EXCEPTION WHEN invalid_parameter_value THEN v_duplicate_found:=SQLERRM='ADMIN_SKU_AUTOMATIC';
    END;
    IF NOT v_duplicate_found THEN RAISE EXCEPTION 'FAIL: existing variant SKU accepted'; END IF;
  END IF;

  v_denied:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Invalid price',NULL,v_slug||'-price',
      v_category,NULL,NULL,NULL,'test',100,90,0,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PRODUCT_INVALID_INPUT';
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: invalid price accepted'; END IF;

  v_denied:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Invalid stock',NULL,v_slug||'-stock',
      v_category,NULL,NULL,NULL,'test',100,NULL,-1,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PRODUCT_INVALID_INPUT';
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: negative stock accepted'; END IF;

  v_denied:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Invalid category',NULL,v_slug||'-cat',
      gen_random_uuid(),NULL,NULL,NULL,'test',100,NULL,0,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PRODUCT_INVALID_CATEGORY';
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: invalid category accepted'; END IF;

  v_denied:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Invalid subcategory',NULL,v_slug||'-sub',
      v_category,gen_random_uuid(),NULL,NULL,'test',100,NULL,0,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_PRODUCT_INVALID_SUBCATEGORY';
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: invalid subcategory accepted'; END IF;

  -- Test current verified administrator memberships without creating new accounts.
  FOR v_member IN SELECT value FROM jsonb_array_elements(v_admins) LOOP
    PERFORM set_config('request.jwt.claim.sub',v_member->>'id',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_member->>'id','role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    v_allowed:=(v_member->>'role') IN ('super_admin','store_admin','product_manager');
    v_denied:=false;
    BEGIN PERFORM public.admin_product_form_options(); EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
    IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: options access for %',v_member->>'role'; END IF;

    -- Super administrator was already tested. Other allowed memberships create
    -- one separate temporary draft; unauthorized roles must be rejected.
    IF (v_member->>'role')<>'super_admin' THEN
      v_role_sku:=v_sku||'-'||replace(upper(v_member->>'role'),'_','-');
      v_denied:=false;
      BEGIN
        PERFORM public.admin_create_product_draft('Role verification draft',NULL,lower(v_role_sku),
          v_category,NULL,NULL,NULL,'Temporary test',100,NULL,0,5);
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true;
      END;
      IF v_allowed=v_denied THEN RAISE EXCEPTION 'FAIL: creation access for %',v_member->>'role'; END IF;
      IF v_allowed THEN v_expected_count:=v_expected_count+1; END IF;
    END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_denied:=false;
  BEGIN PERFORM public.admin_product_form_options(); EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: ordinary customer obtained form options'; END IF;
  v_denied:=false;
  BEGIN
    PERFORM public.admin_create_product_draft('Customer attempt',NULL,v_slug||'-customer',
      v_category,NULL,NULL,NULL,'test',100,NULL,0,5);
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: ordinary customer created product'; END IF;
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id=v_created) THEN RAISE EXCEPTION 'FAIL: draft visible to customer'; END IF;

  -- Check the same draft is hidden from an anonymous storefront session.
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id=v_created) THEN RAISE EXCEPTION 'FAIL: draft visible to guest'; END IF;
  EXECUTE 'RESET ROLE';

  IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id=v_created
    AND p.name='Verification draft' AND p.sku=v_sku AND p.slug=v_slug
    AND p.status='draft' AND p.currency='NGN' AND p.price=125001 AND p.compare_at_price=150000
    AND p.stock_quantity=9 AND p.low_stock_threshold=2 AND p.category_id=v_category
    AND p.subcategory_id IS NOT DISTINCT FROM v_subcategory
    AND NOT p.has_variants AND NOT p.is_featured AND NOT p.is_new_arrival)
  THEN RAISE EXCEPTION 'FAIL: draft values'; END IF;
  IF NOT EXISTS(SELECT 1 FROM novamart_admin.audit_log a WHERE a.actor_id=v_super
    AND a.event='product_draft_created:'||v_created::text) THEN RAISE EXCEPTION 'FAIL: missing audit event'; END IF;
  IF (SELECT count(*) FROM public.products)<>v_expected_count+1 THEN RAISE EXCEPTION 'FAIL: unexpected product writes'; END IF;
  IF EXISTS (SELECT 1 FROM public.product_images i WHERE i.product_id=v_created)
    OR EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id=v_created)
  THEN RAISE EXCEPTION 'FAIL: unexpected images or variants'; END IF;

  RAISE NOTICE 'PASS: draft creation, exact money and stock, duplicate prevention, category checks, % existing roles, audit and storefront isolation. All test writes will roll back.',jsonb_array_length(v_admins);
END;
$test$;
ROLLBACK;
