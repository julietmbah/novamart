-- Run immediately after both sessions return PASS (before the 15-minute hold expires).
DO $test$
DECLARE pid uuid; oa uuid; ob uuid;
BEGIN
  SELECT id INTO STRICT pid FROM public.products WHERE slug='nm-concurrency-lamp-582-f6a7e2' AND sku LIKE 'NM-CONCURRENCY-582-%' AND name='Concurrency Test Lamp 582' AND description='Temporary isolated concurrency test fixture';
  SELECT id INTO STRICT oa FROM public.orders WHERE checkout_key='fa582001-0000-4000-8000-000000000001' AND contact_email='nm-concurrency-582@example.com';
  SELECT id INTO STRICT ob FROM public.orders WHERE checkout_key='fa582001-0000-4000-8000-000000000002' AND contact_email='nm-concurrency-582@example.com';
  IF (SELECT stock_quantity FROM public.products WHERE id=pid) IS DISTINCT FROM 4 OR
     (SELECT available FROM public.checkout_available_stock(ARRAY[pid]) WHERE variant_id IS NULL) IS DISTINCT FROM 1 OR
     (SELECT count(*) FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=oa AND i.product_id=pid AND r.status='held' AND r.quantity=3 AND r.expires_at>clock_timestamp())<>1 OR
     (SELECT count(*) FROM public.payments WHERE order_id=oa AND status='pending' AND environment='test' AND authorization_url IS NULL AND provider_transaction_id IS NULL)<>1 OR
     (SELECT count(*) FROM public.payments WHERE order_id=oa)<>1 OR
     EXISTS(SELECT 1 FROM public.payments WHERE order_id=ob) OR
     EXISTS(SELECT 1 FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=ob) THEN
    RAISE EXCEPTION 'FAIL: concurrency final state';
  END IF;
END;$test$;
SELECT 'PASS - stock 4, reserved 3, available 1; B has no payment or reservation' AS result;
