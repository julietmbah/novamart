-- DEVELOPMENT ONLY. Run after both sessions have ended, even if the test failed.
-- Delete ONLY fixtures created by 01-setup.sql. Never delete real orders or provider transactions.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $test$
DECLARE pid uuid; cat uuid; sid uuid; ids uuid[];
BEGIN
  SELECT id INTO cat FROM public.categories WHERE slug='nm-concurrency-582-f6a7e2' AND name='Concurrency Test 582';
  SELECT id INTO pid FROM public.products WHERE slug='nm-concurrency-lamp-582-f6a7e2' AND sku LIKE 'NM-CONCURRENCY-582-%' AND name='Concurrency Test Lamp 582' AND description='Temporary isolated concurrency test fixture' AND category_id=cat;
  SELECT id INTO sid FROM public.shipping_methods WHERE code='nm-concurrency-582-f6a7e2' AND name='Temporary concurrency delivery';
  IF cat IS NULL OR pid IS NULL OR sid IS NULL THEN RAISE EXCEPTION 'Cleanup refused: fixture missing or changed'; END IF;
  SELECT array_agg(id) INTO ids FROM public.orders WHERE checkout_key IN ('fa582001-0000-4000-8000-000000000001','fa582001-0000-4000-8000-000000000002') AND user_id IS NULL AND contact_email='nm-concurrency-582@example.com' AND shipping_method_id=sid AND status='pending_payment' AND payment_status='unpaid' AND inventory_finalized_at IS NULL;
  IF cardinality(ids) IS DISTINCT FROM 2 OR EXISTS(SELECT 1 FROM public.order_items WHERE order_id=ANY(ids) AND product_id<>pid) OR EXISTS(SELECT 1 FROM public.order_items WHERE product_id=pid AND NOT(order_id=ANY(ids))) OR EXISTS(SELECT 1 FROM public.orders WHERE shipping_method_id=sid AND NOT(id=ANY(ids))) OR EXISTS(SELECT 1 FROM public.products WHERE category_id=cat AND id<>pid) OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=ANY(ids) AND (environment<>'test' OR status<>'pending' OR authorization_url IS NOT NULL OR provider_transaction_id IS NOT NULL OR verified_at IS NOT NULL)) OR EXISTS(SELECT 1 FROM public.payment_webhook_events e JOIN public.payments p ON p.provider_reference=e.provider_reference WHERE p.order_id=ANY(ids)) THEN RAISE EXCEPTION 'Cleanup refused: unexpected or non-fixture data'; END IF;
  DELETE FROM public.inventory_reservations WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id=ANY(ids));
  DELETE FROM public.payments WHERE order_id=ANY(ids);
  DELETE FROM public.order_items WHERE order_id=ANY(ids);
  DELETE FROM public.orders WHERE id=ANY(ids);
  DELETE FROM public.products WHERE id=pid;
  DELETE FROM public.categories WHERE id=cat;
  DELETE FROM public.shipping_methods WHERE id=sid;
END;$test$;
COMMIT;
SELECT 'PASS - isolated concurrency fixtures removed' AS result;
