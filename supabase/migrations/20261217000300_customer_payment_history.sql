-- Phase 6.1: registered customers' own test payment history, read only.
-- Requires Phase 5.9 verified test receipts. Does not alter payment/inventory tables.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_customer_test_payments(p_search text,p_status text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); result jsonb;
BEGIN
  IF owner_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501'; END IF;
  IF p_search IS NULL OR length(p_search)>150 OR p_status IS NULL OR p_status NOT IN
     ('all','incomplete','success','failed','abandoned','review_required','refunded','partially_refunded')
     OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 20
  THEN RAISE EXCEPTION 'INVALID_PAYMENT_FILTERS' USING ERRCODE='22023'; END IF;

  WITH own_rows AS (
    SELECT p.id,p.order_id,o.order_reference,p.provider_reference,p.created_at,p.verified_at,p.amount_kobo,
      CASE
        WHEN p.status IN ('refunded','partially_refunded') THEN p.status
        WHEN p.status='review_required' OR (p.status='success' AND (
          o.payment_status<>'paid' OR o.status NOT IN ('confirmed','processing','shipped','delivered')
          OR NOT o.inventory_managed OR o.inventory_finalized_at IS NULL OR o.paid_at IS NULL
          OR p.verified_at IS NULL OR p.provider_transaction_id IS NULL OR p.amount_kobo<>o.total_kobo
        )) THEN 'review_required'
        WHEN p.status='success' THEN 'success'
        WHEN p.status IN ('failed','abandoned') THEN p.status
        ELSE 'incomplete'
      END AS state
    FROM public.payments p JOIN public.orders o ON o.id=p.order_id
    WHERE o.user_id=owner_id AND p.environment='test' AND p.currency='NGN' AND o.currency='NGN'
  ), matching AS (
    SELECT * FROM own_rows r
    WHERE (p_status='all' OR r.state=p_status)
      AND (btrim(p_search)='' OR strpos(lower(r.order_reference),lower(btrim(p_search)))>0
        OR strpos(lower(r.provider_reference),lower(btrim(p_search)))>0)
  ), page_rows AS (
    SELECT * FROM matching ORDER BY created_at DESC,id DESC LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
  ), cards AS (
    SELECT r.created_at,r.id,jsonb_build_object(
      'orderNumber',r.order_reference,'reference',r.provider_reference,'attemptedAt',r.created_at,
      'verifiedAt',r.verified_at,'amountKobo',r.amount_kobo,'currency','NGN','testMode',true,'status',r.state,
      'receiptAvailable',CASE WHEN r.state='success' AND r.provider_reference ~ '^NMTEST-[a-f0-9]{32}$'
        THEN private.checkout_test_receipt_payload(r.order_id,r.provider_reference) IS NOT NULL ELSE false END
    ) AS payload FROM page_rows r
  )
  SELECT jsonb_build_object(
    'total',(SELECT count(*) FROM matching),
    'summary',(SELECT jsonb_build_object('attempts',count(*),'confirmed',count(*) FILTER (WHERE state='success'),
      'review',count(*) FILTER (WHERE state='review_required')) FROM own_rows),
    'payments',coalesce((SELECT jsonb_agg(payload ORDER BY created_at DESC,id DESC) FROM cards),'[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.list_customer_test_payments(text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_customer_test_payments(text,text,integer,integer) TO authenticated;
COMMIT;
