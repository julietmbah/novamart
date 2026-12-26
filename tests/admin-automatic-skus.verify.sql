-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Phase 7.4.5.1 verification. Run the complete script in development.
-- Every row/audit entry is rolled back. PostgreSQL sequence numbers are not rolled back.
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
  v_product_sku text;
  v_other_sku text;
  v_variant_sku text;
  v_data jsonb;
  v_result jsonb;
  v_before bigint;
  v_slug text:='sku-verify-'||replace(gen_random_uuid()::text,'-','');
  v_failed boolean;
BEGIN
  IF has_table_privilege('authenticated','novamart_admin.catalogue_skus','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon','novamart_admin.catalogue_skus','SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('service_role','novamart_admin.catalogue_skus','INSERT,UPDATE,DELETE')
    OR has_sequence_privilege('authenticated','novamart_admin.catalogue_sku_seq','USAGE')
    OR has_function_privilege('authenticated','novamart_admin.next_catalogue_sku(text)','EXECUTE')
    OR has_table_privilege('authenticated','public.products','INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated','public.product_variants','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: private SKU grants'; END IF;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT upper(btrim(sku)) AS code,'product' AS kind,id FROM public.products
      UNION ALL SELECT upper(btrim(sku)),'variant',id FROM public.product_variants
    ) x LEFT JOIN novamart_admin.catalogue_skus r ON r.normalized_sku=x.code AND r.entity_kind=x.kind AND r.entity_id=x.id
    WHERE r.normalized_sku IS NULL
  ) THEN RAISE EXCEPTION 'FAIL: existing SKU backfill'; END IF;
  SELECT count(*) INTO v_before FROM novamart_admin.catalogue_skus;
  SELECT m.user_id INTO v_admin FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  SELECT id INTO v_category FROM public.categories WHERE is_active LIMIT 1;
  IF v_admin IS NULL OR v_customer IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION 'Verification needs a verified super administrator, ordinary customer and active category.';
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_result:=public.admin_create_product_draft('Automatic code test',NULL,v_slug,v_category,NULL,NULL,NULL,'Temporary fixture',150000,NULL,20,5);
  v_id:=(v_result->>'id')::uuid;
  v_product_sku:=v_result->>'sku';
  v_result:=public.admin_create_product_draft('Second automatic code',NULL,v_slug||'-other',v_category,NULL,NULL,NULL,'Temporary fixture',150000,NULL,2,5);
  v_other:=(v_result->>'id')::uuid;
  v_other_sku:=v_result->>'sku';
  IF coalesce(v_product_sku,'') !~ '^NM-[0-9]{6,19}$' OR coalesce(v_other_sku,'') !~ '^NM-[0-9]{6,19}$'
    OR v_product_sku=v_other_sku THEN RAISE EXCEPTION 'FAIL: automatic product codes'; END IF;
  v_failed:=false;
  BEGIN PERFORM public.admin_create_product_draft('Manual code test','FORGED',v_slug||'-manual',v_category,NULL,NULL,NULL,'Temporary fixture',1,NULL,0,5);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_AUTOMATIC'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: supplied code accepted'; END IF;

  v_data:=public.admin_get_product_for_edit(v_id);
  v_failed:=false;
  BEGIN PERFORM public.admin_update_product_info(v_id,v_data->>'version','Renamed test','FORGED',v_slug,v_category,NULL,NULL,NULL,'Temporary fixture');
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_IMMUTABLE'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: code edit accepted'; END IF;
  v_result:=public.admin_update_product_info(v_id,v_data->>'version','Renamed test',NULL,v_slug,v_category,NULL,NULL,NULL,'Temporary fixture');
  IF v_result->>'sku' IS DISTINCT FROM v_product_sku OR v_result->>'name' IS DISTINCT FROM 'Renamed test' THEN
    RAISE EXCEPTION 'FAIL: rename changed code';
  END IF;
  v_data:=public.admin_get_product_inventory(v_id);
  v_failed:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_data->>'version',NULL,'FORGED','{"colour":"Red"}','#FF0000',NULL,150000,NULL,20,true,true);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_AUTOMATIC'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: manual variant code accepted'; END IF;
  v_failed:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_data->>'version',NULL,NULL,'{"colour":"#FF0000"}','#FF0000',NULL,150000,NULL,20,true,true);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_VARIANT_COLOUR_NAME'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: hex used as colour name'; END IF;
  PERFORM public.admin_save_product_variant(v_id,v_data->>'version',NULL,NULL,'{"colour":"Red"}','#FF0000',NULL,150000,NULL,20,true,true);
  v_data:=public.admin_get_product_inventory(v_id);
  v_variant:=(v_data->'variants'->0->>'id')::uuid;
  v_variant_sku:=v_data->'variants'->0->>'sku';
  IF coalesce(v_variant_sku,'') !~ '^NM-V[0-9]{6,19}$' OR v_data->>'sku' IS DISTINCT FROM v_product_sku OR v_data->'variants'->0->>'stock'<>'20'
    THEN RAISE EXCEPTION 'FAIL: automatic variant code or stock transfer'; END IF;

  v_failed:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_data->>'version',v_variant,'FORGED','{"colour":"Red"}','#FF0000',NULL,160000,NULL,20,true,false);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_IMMUTABLE'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: variant code edit accepted'; END IF;
  PERFORM public.admin_save_product_variant(v_id,v_data->>'version',v_variant,NULL,'{"colour":"Crimson"}','#B91C1C',NULL,160000,NULL,20,true,false);
  v_data:=public.admin_get_product_inventory(v_id);
  IF v_data->'variants'->0->>'sku' IS DISTINCT FROM v_variant_sku OR v_data->'variants'->0->'options'->>'colour'<>'Crimson'
    THEN RAISE EXCEPTION 'FAIL: variant metadata edit changed code'; END IF;
  EXECUTE 'RESET ROLE';
  -- Direct writes by the trusted SQL operator are also covered by the registry.
  -- Exercise case/whitespace-normalized conflicts in BOTH directions.
  v_failed:=false;
  BEGIN
    INSERT INTO public.product_variants(product_id,sku,options,price,stock_quantity)
      VALUES(v_id,lower(v_other_sku),'{"colour":"Blue"}',100,1);
  EXCEPTION WHEN unique_violation THEN v_failed:=SQLERRM='ADMIN_PRODUCT_DUPLICATE_SKU'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: product to variant duplicate'; END IF;
  v_failed:=false;
  BEGIN
    INSERT INTO public.products(category_id,name,slug,sku,description,price,status)
      VALUES(v_category,'Duplicate test',v_slug||'-dup',lower(v_variant_sku),'Temporary',100,'draft');
  EXCEPTION WHEN unique_violation THEN v_failed:=SQLERRM='ADMIN_PRODUCT_DUPLICATE_SKU'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: variant to product duplicate'; END IF;
  v_failed:=false;
  BEGIN UPDATE public.products SET sku='FORGED' WHERE id=v_id;
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_IMMUTABLE'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: direct product code mutation'; END IF;
  v_failed:=false;
  BEGIN UPDATE public.product_variants SET sku='FORGED' WHERE id=v_variant;
  EXCEPTION WHEN invalid_parameter_value THEN v_failed:=SQLERRM='ADMIN_SKU_IMMUTABLE'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: direct variant code mutation'; END IF;
  IF (SELECT count(*) FROM novamart_admin.catalogue_skus)<>v_before+3 THEN RAISE EXCEPTION 'FAIL: registry row count'; END IF;
  IF NOT EXISTS(SELECT 1 FROM novamart_admin.catalogue_skus WHERE normalized_sku=v_variant_sku AND entity_id=v_variant AND entity_kind='variant')
    THEN RAISE EXCEPTION 'FAIL: variant registration'; END IF;
  -- Deleted codes remain reserved. The other draft has no child rows.
  DELETE FROM public.products WHERE id=v_other;
  v_failed:=false;
  BEGIN
    INSERT INTO public.products(category_id,name,slug,sku,description,price,status)
      VALUES(v_category,'Reused code test',v_slug||'-reuse',v_other_sku,'Temporary',100,'draft');
  EXCEPTION WHEN unique_violation THEN v_failed:=SQLERRM='ADMIN_PRODUCT_DUPLICATE_SKU'; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: retired SKU reuse'; END IF;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_failed:=false;
  BEGIN PERFORM public.admin_create_product_draft('Customer attempt',NULL,v_slug||'-denied',v_category,NULL,NULL,NULL,'Temporary fixture',100,NULL,0,5);
  EXCEPTION WHEN insufficient_privilege THEN v_failed:=true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: customer created draft'; END IF;
  v_failed:=false;
  BEGIN PERFORM public.admin_save_product_variant(v_id,v_data->>'version',NULL,NULL,'{"colour":"Blue"}',NULL,NULL,100,NULL,1,true,false);
  EXCEPTION WHEN insufficient_privilege THEN v_failed:=true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: customer created variant'; END IF;
  EXECUTE 'RESET ROLE';
END;
$test$;
ROLLBACK;
SELECT 'PASS - automatic immutable SKUs, registry backfill, cross-table uniqueness, retired codes, colour names, role guards and stock transfer; rows rolled back' AS result;
