-- DEVELOPMENT ONLY. After both sessions ended (even if test failed).
-- Deletes only known synthetic fixture records; refuse any unexpected provider activity.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $test$
DECLARE cat uuid; pid uuid; sid uuid; oid uuid; actor uuid;
  k constant uuid:='fa820001-0000-4000-8000-000000000001';
  session_key constant uuid:='fa820001-0000-4000-8000-000000000002';
BEGIN
  SELECT id INTO cat FROM public.categories WHERE slug='nm-status-race-82-f53e9b' AND name='Status Race 82';
  SELECT id INTO pid FROM public.products WHERE slug='nm-status-race-lamp-82-f53e9b' AND sku LIKE 'NM-STATUS-RACE-82-%'
    AND name='Status Race Lamp 82' AND description='Temporary isolated order status race fixture' AND category_id=cat;
  SELECT id INTO sid FROM public.shipping_methods WHERE code='nm-status-race-82-f53e9b' AND name='Temporary status race delivery';
  SELECT id INTO oid FROM public.orders WHERE checkout_key=k AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid'
    AND shipping_method_id=sid AND status IN ('pending_payment','cancelled') AND payment_status='unpaid' AND inventory_finalized_at IS NULL;
  SELECT actor_id INTO actor FROM novamart_admin.staff_sessions WHERE session_id=session_key;
  IF cat IS NULL OR pid IS NULL OR sid IS NULL OR oid IS NULL OR actor IS NULL
    OR (SELECT count(*) FROM public.order_items WHERE order_id=oid)<>1
    OR NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=oid AND product_id=pid AND quantity=3 AND variant_id IS NULL)
    OR EXISTS(SELECT 1 FROM public.order_items WHERE product_id=pid AND order_id<>oid)
    OR EXISTS(SELECT 1 FROM public.orders WHERE shipping_method_id=sid AND id<>oid)
    OR EXISTS(SELECT 1 FROM public.products WHERE category_id=cat AND id<>pid)
    OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=oid AND (environment<>'test' OR status<>'pending' OR authorization_url IS NOT NULL OR provider_transaction_id IS NOT NULL OR verified_at IS NOT NULL))
    OR EXISTS(SELECT 1 FROM public.payment_webhook_events e JOIN public.payments p ON p.provider_reference=e.provider_reference WHERE p.order_id=oid)
    OR EXISTS(SELECT 1 FROM novamart_admin.order_status_history WHERE order_id=oid AND (actor_id<>actor OR previous_status<>'pending_payment' OR new_status<>'cancelled' OR reason NOT IN ('checkout_abandoned','duplicate_order')))
  THEN RAISE EXCEPTION 'Cleanup refused: missing, changed or non-fixture data'; END IF;
  DELETE FROM novamart_admin.order_status_history WHERE order_id=oid;
  DELETE FROM novamart_admin.audit_log WHERE actor_id=actor AND event IN (
    'order_status_changed:'||oid::text||':pending_payment:cancelled:checkout_abandoned',
    'order_status_changed:'||oid::text||':pending_payment:cancelled:duplicate_order');
  DELETE FROM public.inventory_reservations WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id=oid);
  DELETE FROM public.payments WHERE order_id=oid;
  DELETE FROM public.order_items WHERE order_id=oid;
  DELETE FROM public.orders WHERE id=oid;
  DELETE FROM public.products WHERE id=pid;
  DELETE FROM public.categories WHERE id=cat;
  DELETE FROM public.shipping_methods WHERE id=sid;
  DELETE FROM novamart_admin.staff_sessions WHERE session_id=session_key AND actor_id=actor;
END;$test$;
COMMIT;
SELECT 'PASS - isolated Phase 8.2 status race fixtures removed' AS result;
