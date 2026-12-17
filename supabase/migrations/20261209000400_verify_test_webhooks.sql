-- Test only; reuse the Phase 5.6 order/payment locking and state transitions.
BEGIN;
CREATE OR REPLACE FUNCTION public.process_checkout_test_webhook(p_reference text,p_amount bigint,p_transaction text,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; event_key_value text;
BEGIN
  IF p_reference IS NULL OR p_reference !~ '^NMTEST-[a-f0-9]{32}$' OR p_amount IS NULL OR p_amount<=0 OR p_transaction IS NULL OR p_transaction !~ '^[0-9]{1,20}$' OR p_transaction ~ '^0+$' OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT o1.* INTO o FROM public.orders o1 JOIN public.payments p ON p.order_id=o1.id WHERE p.provider_reference=p_reference AND p.provider='paystack' AND p.environment='test' FOR UPDATE OF o1;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Same locking order as callback; idempotent when callback already recorded success.
  IF NOT public.record_verified_test_payment(o.user_id,o.checkout_key,p_reference,p_amount,p_transaction) THEN RETURN false; END IF;
  event_key_value:='charge.success:'||p_reference;
  INSERT INTO public.payment_webhook_events(provider,event_key,event_type,provider_reference,payload_sha256,status,processed_at)
    VALUES('paystack',event_key_value,'charge.success',p_reference,p_hash,'processed',now())
    ON CONFLICT(provider,event_key) DO NOTHING;
  RETURN true;
END;$fn$;
REVOKE ALL ON FUNCTION public.process_checkout_test_webhook(text,bigint,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_checkout_test_webhook(text,bigint,text,text) TO service_role;
COMMIT;
