-- Phase 7.3: read-only dashboard, based on existing Phase 7.1 RBAC.
-- No new table grants, no changes to customer/checkout/payment/inventory writes.
BEGIN;
CREATE OR REPLACE FUNCTION public.admin_dashboard_analytics(p_days integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_today date := (v_now AT TIME ZONE 'Africa/Lagos')::date;
  v_first date;
  v_start timestamptz;
  v_reports boolean;
  v_payments boolean;
  v_orders boolean;
  v_customers boolean;
  v_products boolean;
  v_inventory boolean;
  v_order_detail boolean;
  v_payment_detail boolean;
  v_stock_detail boolean;
  v_payment_data jsonb := NULL;
  v_order_data jsonb := NULL;
  v_customer_data jsonb := NULL;
  v_product_data jsonb := NULL;
  v_stock_data jsonb := NULL;
  v_recent_orders jsonb := NULL;
  v_recent_transactions jsonb := NULL;
  v_stock_alerts jsonb := NULL;
BEGIN
  -- Always authorize before validating or reading any business data.
  IF NOT public.admin_has_permission('dashboard.read') THEN
    RAISE EXCEPTION 'ADMIN_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_days IS NULL OR p_days NOT IN (7,30,90) THEN
    RAISE EXCEPTION 'INVALID_ANALYTICS_PERIOD' USING ERRCODE = '22023';
  END IF;
  v_first := v_today - (p_days - 1);
  v_start := v_first::timestamp AT TIME ZONE 'Africa/Lagos';

  -- Reports grants aggregates, not individual order/payment/customer records.
  v_reports := public.admin_has_permission('reports.read');
  v_payment_detail := public.admin_has_permission('payments.manage');
  v_order_detail := public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage');
  v_stock_detail := public.admin_has_permission('inventory.manage') OR public.admin_has_permission('products.manage');
  v_payments := v_reports OR v_payment_detail;
  v_orders := v_reports OR v_order_detail;
  v_customers := v_reports OR public.admin_has_permission('customers.read');
  v_products := v_reports OR v_stock_detail;
  v_inventory := v_reports OR v_stock_detail;

  IF v_payments THEN
    -- Count an order once, only if checkout finalized paid inventory and a matching,
    -- verified successful test payment exists. Refunded/review-required and live
    -- payments are excluded. This is simulated gross sales, never real revenue.
    WITH paid AS (
      SELECT o.total_kobo, (o.paid_at AT TIME ZONE 'Africa/Lagos')::date AS day
      FROM public.orders o
      WHERE o.currency = 'NGN' AND o.payment_status = 'paid'
        AND o.status IN ('confirmed','processing','shipped','delivered')
        AND o.inventory_managed AND o.inventory_finalized_at IS NOT NULL
        AND o.paid_at >= v_start AND o.paid_at <= v_now
        AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.order_id = o.id AND p.provider = 'paystack'
            AND p.environment = 'test' AND p.currency = 'NGN'
            AND p.status = 'success' AND p.verified_at IS NOT NULL
            AND p.verified_at <= v_now
            AND p.provider_transaction_id IS NOT NULL AND p.amount_kobo = o.total_kobo
        )
    ), daily AS (
      SELECT v_first + g.day_offset AS day, coalesce(sum(p.total_kobo),0) AS amount
      FROM generate_series(0,p_days-1) AS g(day_offset)
      LEFT JOIN paid p ON p.day = v_first + g.day_offset GROUP BY g.day_offset
    )
    SELECT jsonb_build_object(
      'confirmedSalesKobo', coalesce((SELECT sum(total_kobo) FROM paid),0)::text,
      'confirmedOrders', (SELECT count(*) FROM paid),
      'reviewRequired', (
        SELECT count(DISTINCT o.id) FROM public.orders o JOIN public.payments p ON p.order_id=o.id
        WHERE p.environment='test' AND p.currency='NGN' AND o.currency='NGN'
          AND p.created_at >= v_start AND p.created_at <= v_now
          AND (p.status='review_required' OR o.payment_status='review_required')
      ),
      'daily', (SELECT jsonb_agg(jsonb_build_object('date', day::text, 'amountKobo', amount::text) ORDER BY day) FROM daily)
    ) INTO v_payment_data;
  END IF;

  IF v_orders THEN
    SELECT jsonb_build_object(
      'total', count(*),
      'paid', count(*) FILTER (WHERE o.payment_status='paid'),
      'pendingPayment', count(*) FILTER (WHERE o.status='pending_payment'),
      'confirmed', count(*) FILTER (WHERE o.status='confirmed'),
      'processing', count(*) FILTER (WHERE o.status='processing'),
      'shipped', count(*) FILTER (WHERE o.status='shipped'),
      'delivered', count(*) FILTER (WHERE o.status='delivered'),
      'cancelled', count(*) FILTER (WHERE o.status='cancelled'),
      'expired', count(*) FILTER (WHERE o.status='expired')
    ) INTO v_order_data FROM public.orders o
    WHERE o.created_at >= v_start AND o.created_at <= v_now AND o.currency='NGN';
  END IF;

  IF v_customers THEN
    SELECT jsonb_build_object(
      'total', count(*),
      'newInPeriod', count(*) FILTER (WHERE p.created_at >= v_start)
    ) INTO v_customer_data FROM public.profiles p
    JOIN auth.users u ON u.id=p.id
    WHERE u.email_confirmed_at IS NOT NULL AND u.email_confirmed_at <= v_now
      AND p.created_at <= v_now
      AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=p.id);
  END IF;

  IF v_products THEN
    SELECT jsonb_build_object('active', count(*)) INTO v_product_data
    FROM public.products p WHERE p.status='active' AND p.currency='NGN';
  END IF;

  IF v_inventory THEN
    -- Reuse checkout's availability semantics: active SKUs less unexpired holds.
    -- For products with variants, each active variant is a SKU. The parent
    -- product's low-stock threshold is applied per variant.
    WITH catalogue AS (
      SELECT p.id AS pid, NULL::uuid AS vid, p.name, p.sku, p.stock_quantity AS stock, p.low_stock_threshold AS threshold
      FROM public.products p WHERE p.status='active' AND p.currency='NGN' AND NOT p.has_variants
      UNION ALL
      SELECT p.id,v.id,p.name,v.sku,v.stock_quantity,p.low_stock_threshold
      FROM public.products p JOIN public.product_variants v ON v.product_id=p.id
      WHERE p.status='active' AND p.currency='NGN' AND p.has_variants AND v.is_active
    ), holds AS (
      SELECT i.product_id AS pid,i.variant_id AS vid,sum(r.quantity) AS qty
      FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
      WHERE r.status='held' AND r.expires_at > v_now
      GROUP BY i.product_id,i.variant_id
    ), available AS (
      SELECT c.pid,c.vid,c.name,c.sku,c.threshold,greatest(0,c.stock-coalesce(h.qty,0))::integer AS quantity
      FROM catalogue c LEFT JOIN holds h ON h.pid=c.pid AND h.vid IS NOT DISTINCT FROM c.vid
    )
    SELECT jsonb_build_object(
      'activeSkus',count(*),
      'lowStock',count(*) FILTER (WHERE quantity>0 AND quantity<=threshold),
      'outOfStock',count(*) FILTER (WHERE quantity=0)
    ),
    CASE WHEN v_stock_detail THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.name,'sku',a.sku,'variant',a.vid IS NOT NULL,'available',a.quantity,'threshold',a.threshold) ORDER BY a.quantity,a.sku),'[]'::jsonb)
      FROM (SELECT * FROM available WHERE quantity<=threshold ORDER BY quantity,sku LIMIT 8) a
    ) ELSE NULL END
    INTO v_stock_data,v_stock_alerts FROM available;
  END IF;

  IF v_order_detail THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'reference',o.order_reference,'createdAt',o.created_at,'status',o.status,'paymentStatus',o.payment_status,'amountKobo',o.total_kobo::text
    ) ORDER BY o.created_at DESC,o.id DESC),'[]'::jsonb) INTO v_recent_orders
    FROM (
      SELECT id,order_reference,created_at,status,payment_status,total_kobo FROM public.orders
      WHERE currency='NGN' AND created_at>=v_start AND created_at<=v_now
      ORDER BY created_at DESC,id DESC LIMIT 8
    ) o;
  END IF;

  IF v_payment_detail THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'reference',p.provider_reference,'orderReference',p.order_reference,'createdAt',p.created_at,
      'status',p.state,'amountKobo',p.amount_kobo::text
    ) ORDER BY p.created_at DESC,p.id DESC),'[]'::jsonb) INTO v_recent_transactions
    FROM (
      SELECT p.id,p.provider_reference,o.order_reference,p.created_at,p.amount_kobo,
        CASE
          WHEN p.status IN ('refunded','partially_refunded') THEN p.status
          WHEN p.status='review_required' OR (p.status='success' AND (
            o.payment_status<>'paid' OR o.status NOT IN ('confirmed','processing','shipped','delivered')
            OR NOT o.inventory_managed OR o.inventory_finalized_at IS NULL OR o.paid_at IS NULL
            OR p.verified_at IS NULL OR p.provider_transaction_id IS NULL OR p.amount_kobo<>o.total_kobo
          )) THEN 'review_required'
          ELSE p.status
        END AS state
      FROM public.payments p JOIN public.orders o ON o.id=p.order_id
      WHERE p.environment='test' AND p.currency='NGN' AND o.currency='NGN'
        AND p.created_at>=v_start AND p.created_at<=v_now
      ORDER BY p.created_at DESC,p.id DESC LIMIT 8
    ) p;
  END IF;

  RETURN jsonb_build_object(
    'days',p_days,'startDate',v_first::text,'endDate',v_today::text,'asOf',v_now,
    'timezone','Africa/Lagos','currency','NGN','paymentMode','test',
    'payments',v_payment_data,'orders',v_order_data,'customers',v_customer_data,
    'products',v_product_data,'inventory',v_stock_data,'recentOrders',v_recent_orders,
    'recentTransactions',v_recent_transactions,'stockAlerts',v_stock_alerts
  );
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_dashboard_analytics(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_analytics(integer) TO authenticated;
COMMENT ON FUNCTION public.admin_dashboard_analytics(integer) IS 'Phase 7.3 read-only admin dashboard. Permission-projected aggregates and minimized recent records; NGN test payments only.';
COMMIT;
