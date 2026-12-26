-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Run the whole script in the development Supabase SQL Editor AFTER Phase 7.4.1.
-- Read-only verification: no catalogue, stock, membership or order writes.
BEGIN;
DO $test$
DECLARE
  super_id uuid;
  customer_id uuid;
  admins jsonb;
  member jsonb;
  result jsonb;
  item jsonb;
  expected jsonb;
  expected_row jsonb;
  expected_count bigint;
  expected_counts jsonb;
  expected_stock_counts jsonb;
  expected_category_count bigint;
  selected_category_id uuid;
  variant_query text;
  variant_matches bigint;
  literal_matches bigint;
  status_filter text;
  stock_filter text;
  sort_filter text;
  actual_order jsonb;
  expected_order jsonb;
  page_size integer;
  allowed boolean;
  denied boolean;
  now_at timestamptz := statement_timestamp();
  first_ids jsonb;
BEGIN
  IF has_function_privilege('anon','public.admin_list_products(text,text,uuid,text,text,integer,integer)','EXECUTE')
    OR has_function_privilege('service_role','public.admin_list_products(text,text,uuid,text,text,integer,integer)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_list_products(text,text,uuid,text,text,integer,integer)','EXECUTE')
    OR has_table_privilege('authenticated','public.products','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'FAIL: product RPC or catalogue grants'; END IF;

  SELECT m.user_id INTO super_id FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  SELECT u.id INTO customer_id FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) LIMIT 1;
  IF super_id IS NULL OR customer_id IS NULL THEN
    RAISE EXCEPTION 'Verification needs one active verified super administrator and one verified ordinary customer.';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'role',s.role)),'[]'::jsonb) INTO admins
  FROM (SELECT DISTINCT ON (m.role) m.user_id,m.role FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND u.email_confirmed_at IS NOT NULL ORDER BY m.role,m.user_id) s;

  SELECT count(*),jsonb_build_object('total',count(*),'active',count(*) FILTER(WHERE p.status='active'),
    'draft',count(*) FILTER(WHERE p.status='draft'),'archived',count(*) FILTER(WHERE p.status='archived'))
    INTO expected_count,expected_counts FROM public.products p WHERE p.currency='NGN';
  SELECT p.category_id INTO selected_category_id FROM public.products p WHERE p.currency='NGN' ORDER BY p.id LIMIT 1;
  SELECT count(*) INTO expected_category_count FROM public.products p WHERE p.currency='NGN' AND p.category_id=selected_category_id;
  SELECT left(v.sku,100) INTO variant_query FROM public.product_variants v ORDER BY v.id LIMIT 1;
  SELECT count(*) INTO variant_matches FROM public.products p WHERE p.currency='NGN' AND (
    strpos(lower(p.name),lower(btrim(variant_query)))>0 OR strpos(lower(p.sku),lower(btrim(variant_query)))>0
    OR strpos(lower(coalesce(p.brand,'')),lower(btrim(variant_query)))>0 OR strpos(lower(p.slug),lower(btrim(variant_query)))>0
    OR EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id AND strpos(lower(v.sku),lower(btrim(variant_query)))>0));
  SELECT count(*) INTO literal_matches FROM public.products p WHERE p.currency='NGN' AND (
    strpos(lower(p.name),'%_')>0 OR strpos(lower(p.sku),'%_')>0 OR strpos(lower(coalesce(p.brand,'')),'%_')>0
    OR strpos(lower(p.slug),'%_')>0 OR EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id AND strpos(lower(v.sku),'%_')>0));

  -- Independently derive active SKU prices and available stock, including draft/archived catalogue records.
  WITH per_sku AS (
    SELECT p.id AS pid,NULL::uuid AS vid,p.price,p.stock_quantity AS stock,p.low_stock_threshold AS threshold
    FROM public.products p WHERE p.currency='NGN' AND NOT p.has_variants
    UNION ALL
    SELECT p.id,v.id,v.price,v.stock_quantity,p.low_stock_threshold
    FROM public.products p JOIN public.product_variants v ON v.product_id=p.id
    WHERE p.currency='NGN' AND p.has_variants AND v.is_active
  ), available AS (
    SELECT k.pid,k.price,k.threshold,greatest(0,k.stock-coalesce((
      SELECT sum(r.quantity) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
      WHERE i.product_id=k.pid AND i.variant_id IS NOT DISTINCT FROM k.vid AND r.status='held' AND r.expires_at>now_at
    ),0)) AS qty FROM per_sku k
  ), summary AS (
    SELECT a.pid,count(*) AS skus,min(a.price) AS min_price,max(a.price) AS max_price,sum(a.qty) AS qty,
      bool_or(a.qty<=a.threshold) AS attention FROM available a GROUP BY a.pid
  ), source AS (
    SELECT p.id,p.status,p.category_id,p.has_variants,coalesce(s.skus,0) AS skus,coalesce(s.qty,0) AS qty,
      s.min_price,s.max_price,CASE WHEN coalesce(s.qty,0)=0 THEN 'out_of_stock'
        WHEN s.attention THEN 'low_stock' ELSE 'in_stock' END AS stock
    FROM public.products p LEFT JOIN summary s ON s.pid=p.id WHERE p.currency='NGN'
  )
  SELECT coalesce(jsonb_object_agg(id::text,jsonb_build_object(
    'status',status,'categoryId',category_id,'hasVariants',has_variants,'activeSkus',skus,'available',qty,
    'minPrice',min_price,'maxPrice',max_price,'stockState',stock)),'{}'::jsonb),
    jsonb_build_object('in_stock',count(*) FILTER (WHERE stock='in_stock'),
      'low_stock',count(*) FILTER (WHERE stock='low_stock'),'out_of_stock',count(*) FILTER (WHERE stock='out_of_stock'))
    INTO expected,expected_stock_counts FROM source;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',super_id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',super_id,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();

  FOREACH page_size IN ARRAY ARRAY[10,20,50] LOOP
    result := public.admin_list_products(p_page_size=>page_size);
    IF result->'counts' IS DISTINCT FROM expected_counts
      OR (result->>'total')::bigint IS DISTINCT FROM expected_count
      OR (result->>'pages')::bigint IS DISTINCT FROM greatest(1,(expected_count+page_size-1)/page_size)
      OR jsonb_array_length(result->'rows') IS DISTINCT FROM least(expected_count,page_size)::integer
    THEN RAISE EXCEPTION 'FAIL: count or first page size'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(result->'rows') LOOP
      expected_row:=expected->(item->>'id');
      IF expected_row IS NULL OR NOT (item @> expected_row) OR
        item - ARRAY['id','name','slug','sku','brand','category','subcategory','categoryId','status','hasVariants','activeSkus',
          'totalVariants','available','stockState','minPrice','maxPrice','image','published','updatedAt'] <> '{}'::jsonb
      THEN RAISE EXCEPTION 'FAIL: product price, inventory or response projection'; END IF;
    END LOOP;
  END LOOP;

  result:=public.admin_list_products(p_sort=>'name',p_page=>1000000);
  IF (result->>'page')::bigint IS DISTINCT FROM (result->>'pages')::bigint
    OR jsonb_array_length(result->'rows') IS DISTINCT FROM
      greatest(0,least(10,expected_count-((result->>'page')::bigint-1)*10))::integer
  THEN RAISE EXCEPTION 'FAIL: final page clamping'; END IF;
  IF expected_count>10 THEN
    result:=public.admin_list_products(p_sort=>'name');
    SELECT jsonb_agg(value->>'id') INTO first_ids FROM jsonb_array_elements(result->'rows');
    result:=public.admin_list_products(p_sort=>'name',p_page=>2);
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(result->'rows') x WHERE first_ids ? (x->>'id'))
    THEN RAISE EXCEPTION 'FAIL: overlapping pages'; END IF;
  END IF;

  FOREACH status_filter IN ARRAY ARRAY['active','draft','archived'] LOOP
    result:=public.admin_list_products(p_status=>status_filter);
    IF (result->>'total')::bigint IS DISTINCT FROM (expected_counts->>status_filter)::bigint
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(result->'rows') x WHERE x->>'status'<>status_filter)
    THEN RAISE EXCEPTION 'FAIL: status filter %',status_filter; END IF;
  END LOOP;
  FOREACH stock_filter IN ARRAY ARRAY['in_stock','low_stock','out_of_stock'] LOOP
    result:=public.admin_list_products(p_stock=>stock_filter);
    IF (result->>'total')::bigint IS DISTINCT FROM (expected_stock_counts->>stock_filter)::bigint
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(result->'rows') x WHERE x->>'stockState'<>stock_filter)
    THEN RAISE EXCEPTION 'FAIL: stock filter %',stock_filter; END IF;
  END LOOP;
  FOREACH sort_filter IN ARRAY ARRAY['updated','newest','name','price_asc','price_desc','stock_asc'] LOOP
    result:=public.admin_list_products(p_sort=>sort_filter,p_page_size=>20);
    IF (result->>'total')::bigint IS DISTINCT FROM expected_count THEN RAISE EXCEPTION 'FAIL: sort changed result totals'; END IF;
    IF sort_filter<>'newest' THEN
      SELECT coalesce(jsonb_agg(value->>'id' ORDER BY ord),'[]'::jsonb),
        coalesce(jsonb_agg(value->>'id' ORDER BY
          CASE WHEN sort_filter='updated' THEN (value->>'updatedAt')::timestamptz END DESC NULLS LAST,
          CASE WHEN sort_filter='name' THEN lower(value->>'name') END ASC NULLS LAST,
          CASE WHEN sort_filter='price_asc' THEN (value->>'minPrice')::integer END ASC NULLS LAST,
          CASE WHEN sort_filter='price_desc' THEN (value->>'minPrice')::integer END DESC NULLS LAST,
          CASE WHEN sort_filter='stock_asc' THEN (value->>'available')::numeric END ASC NULLS LAST,
          (value->>'id')::uuid ASC),'[]'::jsonb)
        INTO actual_order,expected_order FROM jsonb_array_elements(result->'rows') WITH ORDINALITY AS x(value,ord);
      IF actual_order IS DISTINCT FROM expected_order THEN RAISE EXCEPTION 'FAIL: sort order %',sort_filter; END IF;
    END IF;
  END LOOP;
  IF selected_category_id IS NOT NULL THEN
    result:=public.admin_list_products(p_category=>selected_category_id);
    IF (result->>'total')::bigint IS DISTINCT FROM expected_category_count THEN RAISE EXCEPTION 'FAIL: category filter'; END IF;
  END IF;
  IF variant_query IS NOT NULL THEN
    result:=public.admin_list_products(p_query=>variant_query);
    IF (result->>'total')::bigint IS DISTINCT FROM variant_matches THEN RAISE EXCEPTION 'FAIL: variant SKU search'; END IF;
  END IF;
  result:=public.admin_list_products(p_query=>'%_');
  IF (result->>'total')::bigint IS DISTINCT FROM literal_matches THEN RAISE EXCEPTION 'FAIL: literal search'; END IF;

  denied:=false;
  BEGIN PERFORM public.admin_list_products(p_page_size=>1000); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: unbounded page size'; END IF;
  denied:=false;
  BEGIN PERFORM public.admin_list_products(p_sort=>'bad'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: invalid sort'; END IF;

  FOR member IN SELECT value FROM jsonb_array_elements(admins) LOOP
    PERFORM set_config('request.jwt.claim.sub',member->>'id',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',member->>'id','role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    allowed:=(member->>'role') IN ('super_admin','store_admin','product_manager');
    denied:=false;
    BEGIN PERFORM public.admin_list_products(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF denied=allowed THEN RAISE EXCEPTION 'FAIL: product access for role %',member->>'role'; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub',customer_id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer_id,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  denied:=false;
  BEGIN PERFORM public.admin_list_products(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: customer gained product listing access'; END IF;
  IF EXISTS(SELECT 1 FROM public.products WHERE status<>'active') THEN RAISE EXCEPTION 'FAIL: customer can see non-public product'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  denied:=false;
  BEGIN PERFORM public.admin_list_products(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: missing identity gained product listing access'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'PASS: listing counts, pagination, search, filters, inventory and price, % administrator role(s), customer and anonymous denial.',jsonb_array_length(admins);
END;
$test$;

ROLLBACK;
