-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Run as one block in the Supabase SQL Editor after the Phase 7.3 migration.
-- Rollback-only verification. Temporary staff session grants and audit events are rolled back. No users, roles, orders, stock or payment rows are modified.
BEGIN;
DO $test$
DECLARE
  super_id uuid;
  customer_id uuid;
  admins jsonb;
  member jsonb;
  r jsonb;
  n integer;
  denied boolean := false;
  now_at timestamptz := statement_timestamp();
  first_day date := (now_at AT TIME ZONE 'Africa/Lagos')::date - 29;
  start_at timestamptz := first_day::timestamp AT TIME ZONE 'Africa/Lagos';
  expected_orders bigint;
  expected_customers bigint;
  expected_products bigint;
  expected_sales numeric;
  expected_confirmed bigint;
  expected_skus bigint;
  expected_low bigint;
  expected_empty bigint;
  reports boolean;
  pay_detail boolean;
  order_detail boolean;
  stock_detail boolean;
BEGIN
  IF has_function_privilege('anon','public.admin_dashboard_analytics(integer)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_dashboard_analytics(integer)','EXECUTE')
  THEN RAISE EXCEPTION 'FAIL: analytics function grants'; END IF;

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

  SELECT count(*) INTO expected_orders FROM public.orders WHERE currency='NGN' AND created_at>=start_at AND created_at<=now_at;
  SELECT count(*) INTO expected_customers FROM public.profiles p JOIN auth.users u ON u.id=p.id
    WHERE u.email_confirmed_at IS NOT NULL AND u.email_confirmed_at<=now_at AND p.created_at<=now_at
      AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=p.id);
  SELECT count(*) INTO expected_products FROM public.products WHERE status='active' AND currency='NGN';

  SELECT count(*), coalesce(sum(total_kobo),0) INTO expected_confirmed,expected_sales
    FROM public.orders o WHERE o.currency='NGN' AND o.payment_status='paid'
    AND o.status IN ('confirmed','processing','shipped','delivered')
    AND o.inventory_managed AND o.inventory_finalized_at IS NOT NULL
    AND o.paid_at>=start_at AND o.paid_at<=now_at
    AND EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.provider='paystack'
      AND p.environment='test' AND p.status='success' AND p.currency='NGN' AND p.verified_at IS NOT NULL
      AND p.verified_at<=now_at AND p.provider_transaction_id IS NOT NULL AND p.amount_kobo=o.total_kobo);
  WITH sku AS (
    SELECT p.id AS pid,NULL::uuid AS vid,p.stock_quantity AS stock,p.low_stock_threshold AS threshold
      FROM public.products p WHERE p.status='active' AND p.currency='NGN' AND NOT p.has_variants
    UNION ALL
    SELECT p.id,v.id,v.stock_quantity,p.low_stock_threshold FROM public.products p JOIN public.product_variants v ON v.product_id=p.id
      WHERE p.status='active' AND p.currency='NGN' AND p.has_variants AND v.is_active
  ), calculated AS (
    SELECT s.threshold, greatest(0,s.stock-coalesce((
      SELECT sum(r.quantity) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
      WHERE i.product_id=s.pid AND i.variant_id IS NOT DISTINCT FROM s.vid AND r.status='held' AND r.expires_at>now_at
    ),0)) AS available FROM sku s
  )
  SELECT count(*),count(*) FILTER (WHERE available>0 AND available<=threshold),count(*) FILTER (WHERE available=0)
    INTO expected_skus, expected_low, expected_empty FROM calculated;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',super_id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',super_id,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();

  FOREACH n IN ARRAY ARRAY[7,30,90] LOOP
    r := public.admin_dashboard_analytics(n);
    IF (r->>'days')::integer IS DISTINCT FROM n OR r->>'paymentMode' IS DISTINCT FROM 'test'
      OR r->>'timezone' IS DISTINCT FROM 'Africa/Lagos'
      OR jsonb_array_length(r->'payments'->'daily') IS DISTINCT FROM n
      OR (SELECT coalesce(sum((x->>'amountKobo')::numeric),0) FROM jsonb_array_elements(r->'payments'->'daily') x)
        IS DISTINCT FROM (r->'payments'->>'confirmedSalesKobo')::numeric
    THEN RAISE EXCEPTION 'FAIL: date range, daily series or test payment totals'; END IF;
  END LOOP;
  r := public.admin_dashboard_analytics(30);
  IF (r->'orders'->>'total')::bigint IS DISTINCT FROM expected_orders
    OR (r->'customers'->>'total')::bigint IS DISTINCT FROM expected_customers
    OR (r->'products'->>'active')::bigint IS DISTINCT FROM expected_products
    OR (r->'payments'->>'confirmedSalesKobo')::numeric IS DISTINCT FROM expected_sales
    OR (r->'payments'->>'confirmedOrders')::bigint IS DISTINCT FROM expected_confirmed
    OR (r->'inventory'->>'activeSkus')::bigint IS DISTINCT FROM expected_skus
    OR (r->'inventory'->>'lowStock')::bigint IS DISTINCT FROM expected_low
    OR (r->'inventory'->>'outOfStock')::bigint IS DISTINCT FROM expected_empty
  THEN RAISE EXCEPTION 'FAIL: dashboard totals differ from source data'; END IF;
  IF jsonb_array_length(r->'recentOrders')>8 OR jsonb_array_length(r->'recentTransactions')>8 OR jsonb_array_length(r->'stockAlerts')>8
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(r->'recentOrders') x WHERE
      x - ARRAY['reference','createdAt','status','paymentStatus','amountKobo'] <> '{}'::jsonb)
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(r->'recentTransactions') x WHERE
      x - ARRAY['reference','orderReference','createdAt','status','amountKobo'] <> '{}'::jsonb)
  THEN RAISE EXCEPTION 'FAIL: too many or unexpected detail fields'; END IF;

  BEGIN
    PERFORM public.admin_dashboard_analytics(365);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: invalid range accepted'; END IF;

  -- Verify the permission projection for one existing member of each role.
  FOR member IN SELECT value FROM jsonb_array_elements(admins) LOOP
    PERFORM set_config('request.jwt.claim.sub',member->>'id',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',member->>'id','role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
    PERFORM public.admin_record_signin();
    r := public.admin_dashboard_analytics(7);
    reports := public.admin_has_permission('reports.read');
    pay_detail := public.admin_has_permission('payments.manage');
    order_detail := public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage');
    stock_detail := public.admin_has_permission('inventory.manage') OR public.admin_has_permission('products.manage');
    IF (r->'payments'<>'null'::jsonb) IS DISTINCT FROM (reports OR pay_detail)
      OR (r->'orders'<>'null'::jsonb) IS DISTINCT FROM (reports OR order_detail)
      OR (r->'customers'<>'null'::jsonb) IS DISTINCT FROM (reports OR public.admin_has_permission('customers.read'))
      OR (r->'products'<>'null'::jsonb) IS DISTINCT FROM (reports OR stock_detail)
      OR (r->'inventory'<>'null'::jsonb) IS DISTINCT FROM (reports OR stock_detail)
      OR (r->'recentOrders'<>'null'::jsonb) IS DISTINCT FROM order_detail
      OR (r->'recentTransactions'<>'null'::jsonb) IS DISTINCT FROM pay_detail
      OR (r->'stockAlerts'<>'null'::jsonb) IS DISTINCT FROM stock_detail
    THEN RAISE EXCEPTION 'FAIL: permission projection for role %',member->>'role'; END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub',customer_id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer_id,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  denied:=false;
  BEGIN PERFORM public.admin_dashboard_analytics(30); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: ordinary customer gained analytics access'; END IF;

  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  denied:=false;
  BEGIN PERFORM public.admin_dashboard_analytics(30); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: missing identity gained analytics access'; END IF;

  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'PASS: dashboard totals, 7/30/90 day ranges, data minimization, % existing administrator role(s), customer denial and anonymous denial.',jsonb_array_length(admins);
END;
$test$;

ROLLBACK;
