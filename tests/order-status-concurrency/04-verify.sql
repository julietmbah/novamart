-- Run after both sessions reported PASS. Either winning path is valid.
DO $test$
DECLARE o public.orders%ROWTYPE; pid uuid; qty bigint; n bigint; audit_n bigint; history_n bigint;
BEGIN
  SELECT * INTO STRICT o FROM public.orders WHERE checkout_key='fa820001-0000-4000-8000-000000000001' AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid';
  SELECT product_id INTO STRICT pid FROM public.order_items WHERE order_id=o.id AND quantity=3;
  SELECT coalesce(sum(r.quantity),0) INTO qty FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
    WHERE i.order_id=o.id AND r.status='held';
  SELECT count(*) INTO n FROM public.payments WHERE order_id=o.id;
  SELECT count(*) INTO audit_n FROM novamart_admin.audit_log WHERE event LIKE 'order_status_changed:'||o.id::text||':%';
  SELECT count(*) INTO history_n FROM novamart_admin.order_status_history WHERE order_id=o.id;
  IF (SELECT stock_quantity FROM public.products WHERE id=pid)<>4 OR o.payment_status<>'unpaid' OR o.inventory_finalized_at IS NOT NULL
    THEN RAISE EXCEPTION 'FAIL: stock or payment changed'; END IF;
  IF o.status='cancelled' AND n=0 AND qty=0 AND audit_n=1 AND history_n=1 AND NOT o.inventory_managed THEN
    RAISE NOTICE 'Cancellation won: one history/audit, no payment/hold.';
  ELSIF o.status='pending_payment' AND n=1 AND qty=3 AND audit_n=0 AND history_n=0 AND o.inventory_managed THEN
    RAISE NOTICE 'Checkout won: one payment/hold, no status audit.';
  ELSE RAISE EXCEPTION 'FAIL: concurrent status/payment consistency'; END IF;
END;$test$;
SELECT 'PASS - exactly one winning path, stock and audit history consistent' AS result;
