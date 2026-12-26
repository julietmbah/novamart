-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY. Stop app/tunnel; use SQL editor as postgres.
-- Requires one verified ordinary TEST customer (no administrator membership).
-- All temporary role grants, fixtures, audit records and test membership changes
-- roll back; generated SKU sequence numbers can have gaps. No Storage or payment API calls.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
DO $test$
DECLARE
  v_customer uuid;
  v_category uuid;
  v_subcategory uuid;
  v_product uuid;
  v_variant uuid;
  v_other uuid;
  v_role text;
  v_actor_role text;
  v_allowed boolean;
  v_denied boolean;
  v_signature text;
  v_table text;
  v_priv text;
  v_call text;
  v_data jsonb;
  v_version text;
  v_prefix text:='security-verify-'||replace(gen_random_uuid()::text,'-','');
  v_before bigint;
  v_order uuid;
  v_item uuid;
  v_confirmation timestamptz;
  v_after bigint;
  v_rpc_signatures text[]:=ARRAY[
    'admin_mfa_eligible()', 'admin_session()', 'admin_has_permission(text)', 'admin_record_signin()',
    'admin_list_products(text,text,uuid,text,text,integer,integer)',
    'admin_product_form_options()', 'admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)',
    'admin_get_product_for_edit(uuid)', 'admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)',
    'admin_get_product_images(uuid)', 'admin_reserve_product_image(uuid,text,text,uuid)',
    'admin_attach_product_image(uuid,text,text)', 'admin_cancel_product_image(text)',
    'admin_change_product_image(uuid,text,uuid,text,text)', 'admin_retired_product_images(uuid)',
    'admin_image_object_allowed(text,text)', 'admin_get_product_inventory(uuid)',
    'admin_save_product_pricing(uuid,text,integer,integer,integer,integer)',
    'admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)',
    'admin_get_product_publication(uuid)', 'admin_change_product_status(uuid,text,text)'];
BEGIN
  SELECT u.id INTO v_customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id)
    ORDER BY u.id LIMIT 1;
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Create a confirmed ordinary test customer before verification.'; END IF;
  FOREACH v_signature IN ARRAY v_rpc_signatures LOOP
    IF NOT has_function_privilege('authenticated','public.'||v_signature,'EXECUTE')
      OR has_function_privilege('anon','public.'||v_signature,'EXECUTE')
      OR has_function_privilege('service_role','public.'||v_signature,'EXECUTE')
      OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.'||v_signature)
        AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""'])
    THEN RAISE EXCEPTION 'FAIL: RPC privilege or definer/search_path: %',v_signature; END IF;
  END LOOP;
  FOREACH v_table IN ARRAY ARRAY['public.products','public.product_variants','public.product_images','public.categories','public.subcategories',
      'novamart_admin.members','novamart_admin.role_permissions','novamart_admin.audit_log','novamart_admin.catalogue_skus','novamart_admin.product_image_objects'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass(v_table) AND relrowsecurity)
    THEN RAISE EXCEPTION 'FAIL: RLS disabled for %',v_table; END IF;
    FOREACH v_actor_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(v_actor_role,v_table,v_priv)
          OR (v_priv IN ('INSERT','UPDATE','REFERENCES') AND has_any_column_privilege(v_actor_role,v_table,v_priv))
        THEN RAISE EXCEPTION 'FAIL: direct % grant to % on %',v_priv,v_actor_role,v_table; END IF;
      END LOOP;
      IF v_table LIKE 'novamart_admin.%' AND (has_table_privilege(v_actor_role,v_table,'SELECT')
        OR has_any_column_privilege(v_actor_role,v_table,'SELECT'))
      THEN RAISE EXCEPTION 'FAIL: private table read %',v_table; END IF;
    END LOOP;
  END LOOP;
  FOREACH v_actor_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_schema_privilege(v_actor_role,'novamart_admin','USAGE') OR has_schema_privilege(v_actor_role,'novamart_admin','CREATE')
      OR has_sequence_privilege(v_actor_role,'novamart_admin.catalogue_sku_seq','USAGE,SELECT,UPDATE')
      OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='novamart_admin' AND has_function_privilege(v_actor_role,p.oid,'EXECUTE'))
    THEN RAISE EXCEPTION 'FAIL: private schema, function or sequence grant: %',v_actor_role; END IF;
  END LOOP;

  INSERT INTO public.categories(name,slug) VALUES('Security fixture',v_prefix) RETURNING id INTO v_category;
  INSERT INTO public.subcategories(category_id,name,slug) VALUES(v_category,'Security fixture',v_prefix||'-sub') RETURNING id INTO v_subcategory;
  INSERT INTO novamart_admin.members(user_id,role) VALUES(v_customer,'product_manager');
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_data:=public.admin_create_product_draft('Security fixture',NULL,v_prefix,v_category,v_subcategory,NULL,NULL,'Fixture',10000,NULL,12,3);
  v_product:=(v_data->>'id')::uuid;
  v_data:=public.admin_create_product_draft('Security variants',NULL,v_prefix||'-v',v_category,v_subcategory,NULL,NULL,'Fixture',10000,NULL,8,3);
  v_other:=(v_data->>'id')::uuid;
  PERFORM public.admin_save_product_variant(v_other,public.admin_get_product_inventory(v_other)->>'version',
    NULL,NULL,'{"colour":"Black"}','#000000',NULL,10000,NULL,8,true,true);
  v_variant:=(public.admin_get_product_inventory(v_other)->'variants'->0->>'id')::uuid;
  EXECUTE 'RESET ROLE';
  SELECT count(*) INTO v_before FROM novamart_admin.audit_log WHERE actor_id=v_customer AND
    event IN ('product_draft_created:'||v_product,'product_draft_created:'||v_other,'product_variant_created:'||v_variant);
  IF v_before<>3 THEN RAISE EXCEPTION 'FAIL: exact actor audit events'; END IF;

  -- Actual DB role checks (not merely the application role parser).
  FOREACH v_role IN ARRAY ARRAY['super_admin','store_admin','product_manager','order_manager','finance_manager','customer_support','analyst','inactive','customer','wildcard'] LOOP
    DELETE FROM novamart_admin.members WHERE user_id=v_customer;
    IF v_role='inactive' THEN
      INSERT INTO novamart_admin.members(user_id,role,active) VALUES(v_customer,'product_manager',false);
    ELSIF v_role='wildcard' THEN
      INSERT INTO novamart_admin.members(user_id,role) VALUES(v_customer,'analyst');
      INSERT INTO novamart_admin.role_permissions(role,permission) VALUES('analyst','*') ON CONFLICT DO NOTHING;
    ELSIF v_role<>'customer' THEN
      INSERT INTO novamart_admin.members(user_id,role) VALUES(v_customer,v_role);
    END IF;
    v_allowed:=v_role IN ('super_admin','store_admin','product_manager');
    EXECUTE 'SET LOCAL ROLE authenticated';
    -- Phase 9.1 revokes grants when membership changes. Test every role
    -- with a newly audited session rather than reusing the previous role's grant.
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    IF public.admin_record_signin() IS DISTINCT FROM (v_role NOT IN ('inactive','customer','wildcard'))
    THEN RAISE EXCEPTION 'FAIL: role sign-in %',v_role; END IF;
    IF public.admin_has_permission('products.manage') IS DISTINCT FROM v_allowed THEN
      RAISE EXCEPTION 'FAIL: product access for %',v_role;
    END IF;
    -- Valid read requests plus intentionally invalid mutation requests. For
    -- authorized roles the mutation must reach validation (not permission denial).
    FOREACH v_call IN ARRAY ARRAY[
      'SELECT public.admin_list_products()','SELECT public.admin_product_form_options()',
      format('SELECT public.admin_get_product_for_edit(%L)',v_product),
      format('SELECT public.admin_get_product_images(%L)',v_product),
      format('SELECT public.admin_get_product_inventory(%L)',v_product),
      format('SELECT public.admin_get_product_publication(%L)',v_product),
      'SELECT public.admin_create_product_draft(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)',
      format('SELECT public.admin_update_product_info(%L,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)',v_product),
      format('SELECT public.admin_reserve_product_image(%L,NULL,NULL,NULL)',v_product),
      format('SELECT public.admin_attach_product_image(%L,NULL,NULL)',v_product),
      format('SELECT public.admin_change_product_image(%L,NULL,NULL,NULL,NULL)',v_product),
      format('SELECT public.admin_save_product_pricing(%L,NULL,NULL,NULL,NULL,NULL)',v_product),
      format('SELECT public.admin_save_product_variant(%L,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)',v_product),
      format('SELECT public.admin_change_product_status(%L,NULL,NULL)',v_product),
      'SELECT public.admin_cancel_product_image(NULL)',
      format('SELECT public.admin_retired_product_images(%L)',v_product)
    ] LOOP
      v_denied:=false;
      BEGIN EXECUTE v_call;
      EXCEPTION WHEN insufficient_privilege THEN v_denied:=true;
        WHEN invalid_parameter_value OR serialization_failure THEN
          IF NOT v_allowed THEN RAISE EXCEPTION 'FAIL: unauthorized request reached validation: % / %',v_role,v_call; END IF;
      END;
      IF v_denied=v_allowed THEN RAISE EXCEPTION 'FAIL: % / %',v_role,v_call; END IF;
    END LOOP;
    IF public.admin_image_object_allowed('not-a-real-path','insert') IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'FAIL: unreserved Storage write';
    END IF;
    -- Admins too must use RPC; direct RLS can never reveal drafts.
    IF EXISTS(SELECT 1 FROM public.products WHERE id IN (v_product,v_other))
      OR EXISTS(SELECT 1 FROM public.product_variants WHERE id=v_variant)
    THEN RAISE EXCEPTION 'FAIL: direct draft visibility %',v_role; END IF;
    EXECUTE 'RESET ROLE';
  END LOOP;
  -- Restore the fixture role grant before proceeding; transaction rolls back anyway.
  DELETE FROM novamart_admin.role_permissions WHERE role='analyst' AND permission='*';
  -- The SQL operator temporarily simulates unconfirmed and missing identities
  -- against the same test account; all changes are inside the rollback.
  DELETE FROM novamart_admin.members WHERE user_id=v_customer;
  INSERT INTO novamart_admin.members(user_id,role) VALUES(v_customer,'product_manager');
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: confirmed staff sign-in'; END IF;
  EXECUTE 'RESET ROLE';
  SELECT email_confirmed_at INTO v_confirmation FROM auth.users WHERE id=v_customer;
  UPDATE auth.users SET email_confirmed_at=NULL WHERE id=v_customer;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.admin_session() IS NOT NULL OR public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'FAIL: unconfirmed admin session';
  END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_get_product_for_edit(v_product);
  EXCEPTION WHEN insufficient_privilege THEN v_denied:=true; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: unconfirmed admin edit access'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE auth.users SET email_confirmed_at=v_confirmation WHERE id=v_customer;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  IF public.admin_session() IS NOT NULL OR public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'FAIL: missing identity';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',v_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  EXECUTE 'RESET ROLE';
  DELETE FROM novamart_admin.members WHERE user_id=v_customer;
  INSERT INTO novamart_admin.members(user_id,role) VALUES(v_customer,'store_admin');
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: new store admin sign-in'; END IF;
  EXECUTE 'RESET ROLE';

  -- Check direct public visibility and aggregate availability agree even when
  -- a category or subcategory is disabled. No existing products are changed.
  UPDATE public.products SET status='active' WHERE id IN(v_product,v_other);
  EXECUTE 'SET LOCAL ROLE anon';
  IF (SELECT count(*) FROM public.checkout_available_stock(ARRAY[v_product,v_other]))<>2 THEN
    RAISE EXCEPTION 'FAIL: visible simple and variant availability';
  END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.subcategories SET is_active=false WHERE id=v_subcategory;
  EXECUTE 'SET LOCAL ROLE anon';
  IF EXISTS (SELECT 1 FROM public.products WHERE id IN(v_product,v_other))
    OR EXISTS (SELECT 1 FROM public.checkout_available_stock(ARRAY[v_product,v_other]))
  THEN RAISE EXCEPTION 'FAIL: inactive subcategory exposure'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.subcategories SET is_active=true WHERE id=v_subcategory;
  UPDATE public.categories SET is_active=false WHERE id=v_category;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS (SELECT 1 FROM public.products WHERE id IN(v_product,v_other))
    OR EXISTS (SELECT 1 FROM public.checkout_available_stock(ARRAY[v_product,v_other]))
  THEN RAISE EXCEPTION 'FAIL: inactive category exposure'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.categories SET is_active=true WHERE id=v_category;
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_version:=public.admin_get_product_inventory(v_product)->>'version';
  PERFORM public.admin_save_product_pricing(v_product,v_version,11000,NULL,10,3);
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_pricing(v_product,v_version,12000,NULL,4,3);
  EXCEPTION WHEN serialization_failure THEN v_denied:=SQLERRM='ADMIN_INVENTORY_STALE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: stale pricing overwrite'; END IF;
  PERFORM public.admin_save_product_pricing(v_product,public.admin_get_product_inventory(v_product)->>'version',11000,NULL,10,3);
  EXECUTE 'RESET ROLE';
  SELECT count(*) INTO v_after FROM novamart_admin.audit_log WHERE actor_id=v_customer AND event='product_pricing_updated:'||v_product;
  IF v_after<>1 OR NOT EXISTS(SELECT 1 FROM public.products WHERE id=v_product AND price=11000 AND stock_quantity=10)
  THEN RAISE EXCEPTION 'FAIL: stale/no-op pricing audit or stock'; END IF;
  -- Hold 3 units of the simple product. Pricing still has its valid version,
  -- but a lower stock count must be rejected and the public count must be net.
  INSERT INTO public.orders(checkout_key,user_id,contact_email,recipient_name,phone,address_line1,city,state,shipping_method_name,subtotal_kobo,shipping_kobo)
    VALUES(gen_random_uuid(),NULL,'security-verify@example.invalid','Test fixture','08000000000','Test address','Lagos','Lagos','Test delivery',33000,0)
    RETURNING id INTO v_order;
  INSERT INTO public.order_items(order_id,product_id,product_name,sku,unit_price_kobo,quantity)
    SELECT v_order,p.id,p.name,p.sku,p.price,3 FROM public.products p WHERE p.id=v_product
    RETURNING id INTO v_item;
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at)
    VALUES(v_item,3,'held',clock_timestamp()+interval '15 minutes');
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT available FROM public.checkout_available_stock(ARRAY[v_product])) IS DISTINCT FROM 7
  THEN RAISE EXCEPTION 'FAIL: base stock minus holds'; END IF;
  v_version:=public.admin_get_product_inventory(v_product)->>'version';
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_pricing(v_product,v_version,11000,NULL,2,3);
  EXCEPTION WHEN invalid_parameter_value THEN v_denied:=SQLERRM='ADMIN_INVENTORY_HELD'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: base hold overwritten'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT stock_quantity FROM public.products WHERE id=v_product) IS DISTINCT FROM 10
    OR (SELECT count(*) FROM novamart_admin.audit_log WHERE actor_id=v_customer AND event='product_pricing_updated:'||v_product)<>1
  THEN RAISE EXCEPTION 'FAIL: rejected hold mutation changed inventory or audit'; END IF;
  RAISE NOTICE 'PASS: grants, RLS, role states, wildcard isolation, visibility, stale writes, base holds and audit';
END;
$test$;
ROLLBACK;

-- Separate isolation transaction. Null arguments deliberately prove the guard
-- is evaluated before lookup/validation, using an authorized test admin.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout='30s';
DO $test$
DECLARE v_admin uuid; v_denied boolean;
BEGIN
  SELECT m.user_id INTO v_admin FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND u.email_confirmed_at IS NOT NULL AND m.role IN ('super_admin','store_admin','product_manager') LIMIT 1;
  IF v_admin IS NULL THEN RAISE EXCEPTION 'An active verified product administrator is required.'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_pricing(NULL,NULL,NULL,NULL,NULL,NULL);
  EXCEPTION WHEN serialization_failure THEN v_denied:=SQLERRM='ADMIN_INVENTORY_STALE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: pricing accepts old transaction snapshot'; END IF;
  v_denied:=false;
  BEGIN PERFORM public.admin_save_product_variant(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
  EXCEPTION WHEN serialization_failure THEN v_denied:=SQLERRM='ADMIN_INVENTORY_STALE'; END;
  IF NOT v_denied THEN RAISE EXCEPTION 'FAIL: variant accepts old transaction snapshot'; END IF;
  EXECUTE 'RESET ROLE';
END;
$test$;
ROLLBACK;
SELECT 'PASS - Phase 7.4.7 security checks; fixtures rolled back' AS result;
