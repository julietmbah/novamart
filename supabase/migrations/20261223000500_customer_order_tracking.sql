-- Phase 8.4: owner-only delivery tracking and timeline, additive read-only projection.
-- Run after 8.3.1. No table writes, grants to private tables or change to checkout/status.
BEGIN;
CREATE OR REPLACE FUNCTION public.list_customer_orders(p_search text,p_status text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); result jsonb;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_search IS NULL OR length(p_search)>100 OR p_status IS NULL OR p_status NOT IN
 ('all','unpaid','confirmed','processing','shipped','delivered','cancelled','expired','refunded','partially_refunded','review_required')
 OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'INVALID_ORDER_FILTERS' USING ERRCODE='22023';
 END IF;
 WITH matching AS (
   SELECT o.id,o.order_reference,o.created_at,o.total_kobo,private.customer_order_state(o.status,o.payment_status) AS state
   FROM public.orders o
   WHERE o.user_id=owner_id
     AND (p_status='all' OR private.customer_order_state(o.status,o.payment_status)=p_status)
     AND (btrim(p_search)='' OR strpos(lower(o.order_reference),lower(btrim(p_search)))>0 OR EXISTS(
       SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND strpos(lower(i.product_name),lower(btrim(p_search)))>0)
       OR (o.payment_status='paid' AND o.status IN ('confirmed','processing','shipped','delivered')
         AND EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment='test')
         AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment<>'test')
         AND EXISTS(SELECT 1 FROM novamart_admin.order_fulfilment f WHERE f.order_id=o.id
           AND strpos(lower(f.tracking_reference),lower(btrim(p_search)))>0)))
 ), page_rows AS (
   SELECT * FROM matching ORDER BY created_at DESC,id DESC LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
 ), cards AS (
   SELECT r.created_at,r.id,jsonb_build_object(
     'orderNumber',r.order_reference,'createdAt',r.created_at,'status',r.state,'totalKobo',r.total_kobo,
     'testMode',EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=r.id AND p.environment='test')
       AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=r.id AND p.environment<>'test'),
     'itemCount',(SELECT coalesce(sum(i.quantity),0) FROM public.order_items i WHERE i.order_id=r.id),
     'preview',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',i.product_name,'quantity',i.quantity) ORDER BY i.created_at,i.id),'[]'::jsonb)
       FROM (SELECT * FROM public.order_items i WHERE i.order_id=r.id ORDER BY i.created_at,i.id LIMIT 2) i)
   ) AS payload FROM page_rows r
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matching),
    'orders',coalesce((SELECT jsonb_agg(payload ORDER BY created_at DESC,id DESC) FROM cards),'[]'::jsonb)) INTO result;
 RETURN result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_customer_order_detail(p_reference text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); o public.orders%ROWTYPE; result jsonb; receipt_value jsonb; test_mode boolean; v_state text; v_shipment jsonb; v_events jsonb;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_reference IS NULL OR p_reference !~ '^NM-[A-F0-9]{32}$' THEN RETURN NULL; END IF;
 SELECT * INTO o FROM public.orders WHERE user_id=owner_id AND order_reference=p_reference;
 IF NOT FOUND THEN RETURN NULL; END IF;
 v_state:=private.customer_order_state(o.status,o.payment_status);
 SELECT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment='test')
   AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment<>'test') INTO test_mode;
 IF test_mode THEN
   SELECT r.payload INTO receipt_value FROM public.payments p
   CROSS JOIN LATERAL (SELECT private.checkout_test_receipt_payload(o.id,p.provider_reference) AS payload) r
   WHERE p.order_id=o.id AND p.environment='test' AND p.status='success' AND r.payload IS NOT NULL
   ORDER BY p.created_at DESC,p.id DESC LIMIT 1;
 END IF;
 -- Only current customer-visible data, no staff identity, reasons, revisions or private history.
 -- The STABLE function reads order state, shipment and transitions from one statement snapshot.
 IF test_mode AND v_state IN ('confirmed','processing','shipped','delivered') THEN
   SELECT jsonb_build_object('provider',f.provider,'trackingReference',f.tracking_reference,
     'estimatedDelivery',f.estimated_delivery) INTO v_shipment
   FROM novamart_admin.order_fulfilment f WHERE f.order_id=o.id;
 END IF;
 SELECT jsonb_build_object(
   'processingAt',CASE WHEN v_state IN ('processing','shipped','delivered') THEN min(h.created_at) FILTER (WHERE h.new_status='processing') END,
   'shippedAt',CASE WHEN v_state IN ('shipped','delivered') THEN min(h.created_at) FILTER (WHERE h.new_status='shipped') END,
   'deliveredAt',CASE WHEN v_state='delivered' THEN min(h.created_at) FILTER (WHERE h.new_status='delivered') END,
   'cancelledAt',CASE WHEN v_state='cancelled' THEN min(h.created_at) FILTER (WHERE h.new_status='cancelled') END
 ) INTO v_events FROM novamart_admin.order_status_history h WHERE h.order_id=o.id;
 SELECT jsonb_build_object(
   'orderNumber',o.order_reference,'createdAt',o.created_at,'paidAt',o.paid_at,
   'status',v_state,'testMode',test_mode,
   'tracking',jsonb_build_object('shipment',v_shipment,'events',v_events),
   'recipientName',o.recipient_name,'deliveryAddress',concat_ws(', ',o.address_line1,nullif(o.address_line2,''),o.city,o.state,nullif(o.postal_code,''),'Nigeria'),
   'shippingMethod',o.shipping_method_name,'subtotalKobo',o.subtotal_kobo,'shippingKobo',o.shipping_kobo,'totalKobo',o.total_kobo,
   'receipt',receipt_value,'items',coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'productId',i.product_id,'variantId',i.variant_id,'name',i.product_name,'options',i.variant_options,
      'quantity',i.quantity,'unitPriceKobo',i.unit_price_kobo,'lineTotalKobo',i.line_total_kobo) ORDER BY i.created_at,i.id),'[]'::jsonb))
 INTO result FROM public.order_items i WHERE i.order_id=o.id;
 RETURN result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.list_customer_orders(text,text,integer,integer),public.get_customer_order_detail(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_customer_orders(text,text,integer,integer),public.get_customer_order_detail(text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
