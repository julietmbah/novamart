-- Phase 8.1: read-only order workspace. Apply after 7.4.7.1.
-- No changes to order/payment/inventory rows, checkout RPCs or existing RLS.
BEGIN;
CREATE INDEX IF NOT EXISTS admin_orders_created_id_idx ON public.orders(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS admin_orders_payment_created_idx ON public.orders(payment_status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS admin_order_items_order_created_idx ON public.order_items(order_id,created_at,id);

CREATE FUNCTION public.admin_list_orders(
  p_query text DEFAULT '', p_status text DEFAULT 'all', p_payment text DEFAULT 'all',
  p_customer text DEFAULT 'all', p_days integer DEFAULT 0, p_sort text DEFAULT 'newest',
  p_page integer DEFAULT 1, p_page_size integer DEFAULT 10
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
  v_query text; v_start timestamptz; v_total bigint; v_pages bigint; v_page bigint;
  v_counts jsonb; v_rows jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT
    (public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage')) THEN
    RAISE EXCEPTION 'ADMIN_ORDERS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_query IS NULL OR length(p_query)>100 OR p_query ~ '[[:cntrl:]]'
    OR p_status IS NULL OR p_status NOT IN ('all','pending_payment','confirmed','processing','shipped','delivered','cancelled','expired')
    OR p_payment IS NULL OR p_payment NOT IN ('all','unpaid','paid','refunded','partially_refunded','review_required')
    OR p_customer IS NULL OR p_customer NOT IN ('all','account','guest')
    OR p_days IS NULL OR p_days NOT IN (0,7,30,90)
    OR p_sort IS NULL OR p_sort NOT IN ('newest','oldest','total_desc','total_asc')
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000
    OR p_page_size IS NULL OR p_page_size NOT IN (10,20,50) THEN
    RAISE EXCEPTION 'INVALID_ADMIN_ORDER_FILTERS' USING ERRCODE='22023';
  END IF;
  v_query:=lower(btrim(p_query));
  v_start:=(((statement_timestamp() AT TIME ZONE 'Africa/Lagos')::date-(p_days-1))::timestamp AT TIME ZONE 'Africa/Lagos');

  SELECT jsonb_build_object('total',count(*),'pendingPayment',count(*) FILTER (WHERE status='pending_payment'),
     'paid',count(*) FILTER (WHERE payment_status='paid'),'delivered',count(*) FILTER (WHERE status='delivered'))
    INTO v_counts FROM public.orders WHERE currency='NGN';

  -- Literal substring matching, not LIKE wildcard or dynamic SQL. Only snapshot
  -- fields are searched; current customer profiles and catalogue are not joined.
  WITH matching AS MATERIALIZED (
    SELECT o.id,o.created_at,o.total_kobo
    FROM public.orders o
    WHERE o.currency='NGN'
      AND (p_status='all' OR o.status=p_status)
      AND (p_payment='all' OR o.payment_status=p_payment)
      AND (p_customer='all' OR (p_customer='account' AND o.user_id IS NOT NULL) OR (p_customer='guest' AND o.user_id IS NULL))
      AND (p_days=0 OR (o.created_at>=v_start AND o.created_at<=statement_timestamp()))
      AND (v_query='' OR strpos(lower(o.order_reference),v_query)>0
        OR strpos(lower(o.recipient_name),v_query)>0 OR strpos(lower(o.contact_email),v_query)>0
        OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id
          AND (strpos(lower(i.product_name),v_query)>0 OR strpos(lower(i.sku),v_query)>0)))
  ), counts AS (SELECT count(*) AS total FROM matching),
  pagination AS (SELECT total,greatest(1,(total+p_page_size-1)/p_page_size) AS pages FROM counts),
  selected AS (
    SELECT m.* FROM matching m
    ORDER BY CASE WHEN p_sort='total_desc' THEN m.total_kobo END DESC,
      CASE WHEN p_sort='total_asc' THEN m.total_kobo END ASC,
      CASE WHEN p_sort='oldest' THEN m.created_at END ASC, m.created_at DESC,m.id DESC
    LIMIT p_page_size OFFSET ((SELECT least(p_page,pages) FROM pagination)-1)*p_page_size
  ), payload AS (
    SELECT s.*,jsonb_build_object(
      'id',o.id,'reference',o.order_reference,'recipientName',o.recipient_name,
      'customerType',CASE WHEN o.user_id IS NULL THEN 'guest' ELSE 'account' END,
      'createdAt',o.created_at,'status',o.status,'paymentStatus',o.payment_status,
      'totalKobo',o.total_kobo::text,'units',(SELECT coalesce(sum(i.quantity),0) FROM public.order_items i WHERE i.order_id=o.id)
    ) AS row FROM selected s JOIN public.orders o ON o.id=s.id
  )
  SELECT total,pages,least(p_page,pages),
    coalesce((SELECT jsonb_agg(row ORDER BY
      CASE WHEN p_sort='total_desc' THEN total_kobo END DESC,
      CASE WHEN p_sort='total_asc' THEN total_kobo END ASC,
      CASE WHEN p_sort='oldest' THEN created_at END ASC,created_at DESC,id DESC) FROM payload),'[]'::jsonb)
  INTO v_total,v_pages,v_page,v_rows FROM pagination;
  RETURN jsonb_build_object('currency','NGN','counts',v_counts,'total',v_total,
     'page',v_page,'pages',v_pages,'pageSize',p_page_size,'rows',v_rows);
END;$fn$;

CREATE FUNCTION public.admin_get_order_detail(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; v_items jsonb; v_line_count bigint; v_units bigint;
  v_line_subtotal numeric; v_attempts bigint; v_test bigint; v_live bigint; v_held bigint;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT
    (public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage')) THEN
    RAISE EXCEPTION 'ADMIN_ORDERS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO o FROM public.orders WHERE id=p_order_id AND currency='NGN';
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT count(*),coalesce(sum(quantity),0),coalesce(sum(line_total_kobo),0)
    INTO v_line_count,v_units,v_line_subtotal FROM public.order_items WHERE order_id=o.id;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'name',i.product_name,'sku',i.sku,
    'options',coalesce((SELECT jsonb_object_agg(e.key,e.value)
      FROM jsonb_each(i.variant_options) e WHERE jsonb_typeof(e.value)='string'
        AND length(e.key) BETWEEN 1 AND 100 AND length(e.value #>> '{}')<=200),'{}'::jsonb),
    'quantity',i.quantity,'unitPriceKobo',i.unit_price_kobo::text,'lineTotalKobo',i.line_total_kobo::text
  ) ORDER BY i.created_at,i.id),'[]'::jsonb) INTO v_items
  FROM (SELECT id,product_name,sku,variant_options,quantity,unit_price_kobo,line_total_kobo,created_at
    FROM public.order_items WHERE order_id=o.id ORDER BY created_at,id LIMIT 100) i;

  -- Order-level payment summary only. The payment-management permission and
  -- provider transaction/reference/authorization data remain separate.
  SELECT count(*),count(*) FILTER (WHERE environment='test'),count(*) FILTER (WHERE environment='live')
    INTO v_attempts,v_test,v_live FROM public.payments WHERE order_id=o.id AND currency='NGN';
  SELECT coalesce(sum(r.quantity),0) INTO v_held FROM public.inventory_reservations r
    JOIN public.order_items i ON i.id=r.order_item_id
    WHERE i.order_id=o.id AND r.status='held' AND r.expires_at>statement_timestamp();

  RETURN jsonb_build_object(
    'currency','NGN','id',o.id,'reference',o.order_reference,'recipientName',o.recipient_name,
    'customerType',CASE WHEN o.user_id IS NULL THEN 'guest' ELSE 'account' END,
    'contactEmail',o.contact_email,'phone',o.phone,
    'delivery',jsonb_build_object('address1',o.address_line1,'address2',o.address_line2,
      'city',o.city,'state',o.state,'postalCode',o.postal_code,'countryCode',o.country_code,
      'shippingMethod',o.shipping_method_name),
    'createdAt',o.created_at,'updatedAt',o.updated_at,'paidAt',o.paid_at,
    'status',o.status,'paymentStatus',o.payment_status,
    'subtotalKobo',o.subtotal_kobo::text,'shippingKobo',o.shipping_kobo::text,'totalKobo',o.total_kobo::text,
    'units',v_units,'lineCount',v_line_count,'items',v_items,'snapshotMatchesSubtotal',v_line_subtotal=o.subtotal_kobo,
    'payment',jsonb_build_object('attemptCount',v_attempts,'mode',CASE WHEN v_attempts=0 THEN 'none'
      WHEN v_test=v_attempts THEN 'test' WHEN v_live=v_attempts THEN 'live' ELSE 'mixed' END),
    'inventory',jsonb_build_object('managed',o.inventory_managed,'finalizedAt',o.inventory_finalized_at,'heldUnits',v_held)
  );
END;$fn$;
REVOKE ALL ON FUNCTION public.admin_list_orders(text,text,text,text,integer,text,integer,integer),
  public.admin_get_order_detail(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_orders(text,text,text,text,integer,text,integer,integer),
  public.admin_get_order_detail(uuid) TO authenticated;
COMMENT ON FUNCTION public.admin_list_orders(text,text,text,text,integer,text,integer,integer)
  IS 'Audited staff order permissions; read-only bounded projection, including guest orders.';
COMMENT ON FUNCTION public.admin_get_order_detail(uuid)
  IS 'Audited staff order permissions; historical snapshots and order-level payment/hold summary only.';
COMMIT;
