-- Phase 5.10: customer-owned, read-only order views. Requires Phase 5.9.
BEGIN;
CREATE OR REPLACE FUNCTION private.customer_order_state(p_status text,p_payment text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE
  WHEN p_payment='review_required' THEN 'review_required'
  WHEN p_payment IN ('refunded','partially_refunded') THEN p_payment
  WHEN p_status IN ('cancelled','expired') THEN p_status
  WHEN p_payment='paid' AND p_status IN ('confirmed','processing','shipped','delivered') THEN p_status
  WHEN p_payment='paid' THEN 'review_required'
  ELSE 'unpaid' END;
$fn$;
REVOKE ALL ON FUNCTION private.customer_order_state(text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.list_customer_orders(p_search text,p_status text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); result jsonb;
BEGIN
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
       SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND strpos(lower(i.product_name),lower(btrim(p_search)))>0))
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
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); o public.orders%ROWTYPE; result jsonb; receipt_value jsonb; test_mode boolean;
BEGIN
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_reference IS NULL OR p_reference !~ '^NM-[A-F0-9]{32}$' THEN RETURN NULL; END IF;
 SELECT * INTO o FROM public.orders WHERE user_id=owner_id AND order_reference=p_reference;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment='test')
   AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment<>'test') INTO test_mode;
 IF test_mode THEN
   SELECT r.payload INTO receipt_value FROM public.payments p
   CROSS JOIN LATERAL (SELECT private.checkout_test_receipt_payload(o.id,p.provider_reference) AS payload) r
   WHERE p.order_id=o.id AND p.environment='test' AND p.status='success' AND r.payload IS NOT NULL
   ORDER BY p.created_at DESC,p.id DESC LIMIT 1;
 END IF;
 SELECT jsonb_build_object(
   'orderNumber',o.order_reference,'createdAt',o.created_at,'paidAt',o.paid_at,
   'status',private.customer_order_state(o.status,o.payment_status),'testMode',test_mode,
   'recipientName',o.recipient_name,'deliveryAddress',concat_ws(', ',o.address_line1,nullif(o.address_line2,''),o.city,o.state,nullif(o.postal_code,''),'Nigeria'),
   'shippingMethod',o.shipping_method_name,'subtotalKobo',o.subtotal_kobo,'shippingKobo',o.shipping_kobo,'totalKobo',o.total_kobo,
   'receipt',receipt_value,'items',coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'productId',i.product_id,'variantId',i.variant_id,'name',i.product_name,'options',i.variant_options,
      'quantity',i.quantity,'unitPriceKobo',i.unit_price_kobo,'lineTotalKobo',i.line_total_kobo) ORDER BY i.created_at,i.id),'[]'::jsonb))
 INTO result FROM public.order_items i WHERE i.order_id=o.id;
 RETURN result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.list_customer_orders(text,text,integer,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_customer_order_detail(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_customer_orders(text,text,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_order_detail(text) TO authenticated;
COMMIT;
