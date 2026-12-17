-- Phase 5.9: read-only confirmed test receipts and a transactional email outbox.
-- No alteration to existing payment/stock state transitions. No historical emails.
BEGIN;

CREATE OR REPLACE FUNCTION private.checkout_test_receipt_payload(p_order uuid,p_reference text)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path='' AS $fn$
  SELECT jsonb_build_object(
    'receiptNumber','NMR-'||substring(o.order_reference from 4),
    'orderNumber',o.order_reference,'paymentReference',p.provider_reference,
    'paidAt',o.paid_at,'currency',o.currency,'testMode',true,
    'recipientName',o.recipient_name,'deliveryAddress',
    concat_ws(', ',o.address_line1,nullif(o.address_line2,''),o.city,o.state,nullif(o.postal_code,''),'Nigeria'),
    'shippingMethod',o.shipping_method_name,
    'subtotalKobo',o.subtotal_kobo,'shippingKobo',o.shipping_kobo,'totalKobo',o.total_kobo,
    'items',i.lines
  )
  FROM public.orders o
  JOIN public.payments p ON p.order_id=o.id AND p.provider_reference=p_reference
  CROSS JOIN LATERAL (
    SELECT count(*) AS line_count,coalesce(sum(x.line_total_kobo),0) AS subtotal,
      jsonb_agg(jsonb_build_object('id',x.id,'name',x.product_name,'options',x.variant_options,
        'quantity',x.quantity,'unitPriceKobo',x.unit_price_kobo,'lineTotalKobo',x.line_total_kobo)
        ORDER BY x.created_at,x.id) AS lines
    FROM public.order_items x WHERE x.order_id=o.id
  ) i
  WHERE o.id=p_order AND o.inventory_managed AND o.inventory_finalized_at IS NOT NULL
    AND o.paid_at IS NOT NULL AND o.payment_status='paid'
    AND o.status IN ('confirmed','processing','shipped','delivered')
    AND o.currency='NGN' AND p.currency='NGN' AND p.environment='test'
    AND p.provider='paystack' AND p.status='success' AND p.provider_transaction_id IS NOT NULL
    AND p.verified_at IS NOT NULL AND p.amount_kobo=o.total_kobo
    AND i.line_count BETWEEN 1 AND 50 AND i.subtotal=o.subtotal_kobo;
$fn$;
REVOKE ALL ON FUNCTION private.checkout_test_receipt_payload(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.checkout_test_receipt_payload(uuid,text) TO service_role;

-- Registered customers may retrieve their own receipt in another browser.
-- Guests must supply their high-entropy checkout key AND payment reference.
-- No guest lookup by order number, email, or reference alone.
CREATE OR REPLACE FUNCTION public.get_checkout_test_receipt(p_user uuid,p_key uuid,p_reference text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT CASE WHEN r.payload IS NOT NULL
    THEN jsonb_build_object('receipt',r.payload,'userId',o.user_id,'attemptMatches',p_key IS NOT NULL AND o.checkout_key=p_key)
    ELSE NULL END
  FROM public.orders o
  JOIN public.payments p ON p.order_id=o.id AND p.provider_reference=p_reference
  CROSS JOIN LATERAL (SELECT private.checkout_test_receipt_payload(o.id,p_reference) AS payload) r
  WHERE p_reference ~ '^NMTEST-[a-f0-9]{32}$'
    AND ((p_user IS NOT NULL AND o.user_id=p_user) OR
         (p_user IS NULL AND o.user_id IS NULL AND p_key IS NOT NULL AND o.checkout_key=p_key));
$fn$;
REVOKE ALL ON FUNCTION public.get_checkout_test_receipt(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_checkout_test_receipt(uuid,uuid,text) TO service_role;

CREATE TABLE public.checkout_test_receipt_emails (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
  recipient text NOT NULL,
  receipt jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','review_required')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count>=0),
  first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claim_token uuid,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.checkout_test_receipt_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.checkout_test_receipt_emails FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.checkout_test_receipt_emails TO service_role;

CREATE OR REPLACE FUNCTION private.enqueue_checkout_test_receipt_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE receipt_value jsonb; payment_ref text;
BEGIN
  IF NEW.payment_status<>'paid' OR NEW.inventory_finalized_at IS NULL
     OR OLD.inventory_finalized_at IS NOT NULL THEN RETURN NEW; END IF;
  SELECT p.provider_reference INTO payment_ref FROM public.payments p
  WHERE p.order_id=NEW.id AND p.environment='test' AND p.status='success'
    AND p.amount_kobo=NEW.total_kobo ORDER BY p.created_at,p.id LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  receipt_value:=private.checkout_test_receipt_payload(NEW.id,payment_ref);
  IF receipt_value IS NOT NULL THEN
    INSERT INTO public.checkout_test_receipt_emails(order_id,recipient,receipt)
    VALUES(NEW.id,NEW.contact_email,receipt_value) ON CONFLICT(order_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;$fn$;
REVOKE ALL ON FUNCTION private.enqueue_checkout_test_receipt_email() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER checkout_enqueue_test_receipt_email
AFTER UPDATE OF payment_status,inventory_finalized_at ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.enqueue_checkout_test_receipt_email();

-- Only explicitly allowlisted test recipients can be claimed. Re-check that
-- the order is still confirmed before sending; never enqueue historical rows.
CREATE OR REPLACE FUNCTION public.claim_checkout_test_receipt_email(p_allowlist text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE j public.checkout_test_receipt_emails%ROWTYPE;
BEGIN
  -- Resend's idempotency retention is 24 hours. Stop retries before that
  -- boundary, and require manual review rather than risk a duplicate message.
  UPDATE public.checkout_test_receipt_emails SET status='review_required',last_error='retry_window_elapsed',claim_token=NULL
    WHERE status IN ('pending','processing') AND first_attempt_at<=clock_timestamp()-interval '23 hours';
  SELECT e.* INTO j FROM public.checkout_test_receipt_emails e
  WHERE lower(btrim(e.recipient))=ANY(p_allowlist)
    AND e.next_attempt_at<=clock_timestamp()
    AND (e.status='pending' OR (e.status='processing' AND e.claimed_at<=clock_timestamp()-interval '5 minutes'))
    AND private.checkout_test_receipt_payload(e.order_id,e.receipt->>'paymentReference') IS NOT NULL
  ORDER BY e.created_at,e.order_id LIMIT 1 FOR UPDATE OF e SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.checkout_test_receipt_emails SET status='processing',claimed_at=clock_timestamp(),
    first_attempt_at=coalesce(first_attempt_at,clock_timestamp()),attempt_count=attempt_count+1,
    claim_token=gen_random_uuid() WHERE order_id=j.order_id RETURNING * INTO j;
  RETURN jsonb_build_object('orderId',j.order_id,'recipient',j.recipient,'receipt',j.receipt,'claimToken',j.claim_token);
END;$fn$;
REVOKE ALL ON FUNCTION public.claim_checkout_test_receipt_email(text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_checkout_test_receipt_email(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.finish_checkout_test_receipt_email(p_order uuid,p_claim uuid,p_result text,p_provider_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent','retry','review_required') OR
    (p_result='sent' AND (p_provider_id IS NULL OR length(p_provider_id) NOT BETWEEN 1 AND 150)) THEN RETURN false; END IF;
  UPDATE public.checkout_test_receipt_emails SET
    status=CASE WHEN p_result='retry' THEN 'pending' ELSE p_result END,
    sent_at=CASE WHEN p_result='sent' THEN clock_timestamp() ELSE NULL END,
    provider_message_id=CASE WHEN p_result='sent' THEN p_provider_id ELSE NULL END,
    last_error=CASE WHEN p_result='sent' THEN NULL ELSE p_result END,
    next_attempt_at=clock_timestamp()+interval '5 minutes',claim_token=NULL
  WHERE order_id=p_order AND claim_token=p_claim AND status='processing';
  RETURN FOUND;
END;$fn$;
REVOKE ALL ON FUNCTION public.finish_checkout_test_receipt_email(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_checkout_test_receipt_email(uuid,uuid,text,text) TO service_role;
COMMIT;
