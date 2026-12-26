-- Phase 5.6: test-mode only. No inventory allocation or fulfilment.
BEGIN;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS authorization_url text CHECK (authorization_url IS NULL OR (length(authorization_url)<=2048 AND authorization_url LIKE 'https://checkout.paystack.com/%'));
CREATE OR REPLACE FUNCTION public.begin_checkout_test_payment(p_user uuid,p_key uuid,p_order text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; t public.payments%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders WHERE checkout_key=p_key AND order_reference=p_order AND user_id IS NOT DISTINCT FROM p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF o.status<>'pending_payment' OR o.payment_status<>'unpaid' THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
  -- Serialize the first attempt using the order row lock. Never create another attempt automatically.
  SELECT * INTO t FROM public.payments WHERE order_id=o.id ORDER BY created_at DESC,id LIMIT 1;
  IF FOUND THEN
    IF t.environment<>'test' OR t.status NOT IN ('pending','initialized') THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
    RETURN jsonb_build_object('created',false,'reference',t.provider_reference,'url',t.authorization_url,'status',t.status);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shipping_methods s WHERE s.id=o.shipping_method_id AND s.is_active AND s.fee_kobo=o.shipping_kobo AND s.currency=o.currency AND (s.destination_state IS NULL OR lower(btrim(s.destination_state))=lower(o.state) OR (o.state='FCT' AND lower(btrim(s.destination_state)) IN ('abuja','federal capital territory','fct abuja','abuja fct')))) THEN RAISE EXCEPTION 'DELIVERY_CHANGED' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id) OR EXISTS(
    SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id LEFT JOIN public.product_variants v ON v.id=i.variant_id AND v.product_id=p.id
    WHERE i.order_id=o.id AND (p.status<>'active' OR p.currency<>o.currency OR (i.variant_id IS NULL AND (p.has_variants OR p.price<>i.unit_price_kobo OR p.stock_quantity<i.quantity)) OR (i.variant_id IS NOT NULL AND (NOT p.has_variants OR v.id IS NULL OR NOT v.is_active OR v.price<>i.unit_price_kobo OR v.stock_quantity<i.quantity)))
  ) THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.payments(order_id,provider_reference,amount_kobo,currency,environment,status)
  VALUES(o.id,'NMTEST-'||replace(gen_random_uuid()::text,'-',''),o.total_kobo,o.currency,'test','pending') RETURNING * INTO t;
  RETURN jsonb_build_object('created',true,'reference',t.provider_reference,'email',o.contact_email,'amount',t.amount_kobo,'currency',t.currency);
END;$fn$;
-- Only called by the backend after checking the provider's exact reference, amount and currency.
CREATE OR REPLACE FUNCTION public.record_verified_test_payment(p_user uuid,p_key uuid,p_reference text,p_amount bigint,p_transaction text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; t public.payments%ROWTYPE;
BEGIN
  SELECT o1.* INTO o FROM public.orders o1 JOIN public.payments t1 ON t1.order_id=o1.id WHERE t1.provider_reference=p_reference AND o1.checkout_key=p_key AND o1.user_id IS NOT DISTINCT FROM p_user FOR UPDATE OF o1;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO t FROM public.payments WHERE provider_reference=p_reference AND order_id=o.id FOR UPDATE;
  IF NOT FOUND OR t.environment<>'test' OR t.currency<>'NGN' OR t.amount_kobo IS DISTINCT FROM p_amount OR o.total_kobo IS DISTINCT FROM p_amount OR p_transaction IS NULL OR p_transaction !~ '^[0-9]{1,20}$' THEN RETURN false; END IF;
  IF t.status='success' THEN RETURN t.provider_transaction_id=p_transaction AND o.payment_status='review_required'; END IF;
  IF t.status NOT IN ('pending','initialized') OR o.status<>'pending_payment' OR o.payment_status<>'unpaid' THEN RETURN false; END IF;
  UPDATE public.payments SET status='success',provider_transaction_id=p_transaction,verified_at=now(),authorization_url=NULL WHERE id=t.id;
  -- Test payment verified, but the order is not confirmed/ready for fulfilment. Phase 5.7/5.8 finalizes the lifecycle.
  UPDATE public.orders SET payment_status='review_required' WHERE id=o.id;
  RETURN true;
END;$fn$;
REVOKE ALL ON FUNCTION public.begin_checkout_test_payment(uuid,uuid,text),public.record_verified_test_payment(uuid,uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_checkout_test_payment(uuid,uuid,text),public.record_verified_test_payment(uuid,uuid,text,bigint,text) TO service_role;
COMMIT;
