-- Phase 5.8: development/test database only. Apply with both app and tunnel stopped.
-- Existing successful/uncertain test payments are preserved. No stock is changed by migration itself.
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS inventory_managed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS inventory_cart_revision bigint,
  ADD COLUMN IF NOT EXISTS inventory_finalized_at timestamptz;
CREATE INDEX IF NOT EXISTS checkout_inventory_active_item_idx ON public.inventory_reservations(order_item_id,expires_at) WHERE status='held';

-- Every checkout allocator takes the same parent locks first, then variant locks.
CREATE OR REPLACE FUNCTION private.lock_checkout_inventory(p_order uuid) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
  PERFORM p.id FROM public.products p WHERE EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id=p_order AND i.product_id=p.id) ORDER BY p.id FOR UPDATE OF p;
  PERFORM v.id FROM public.product_variants v WHERE EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id=p_order AND i.variant_id=v.id) ORDER BY v.product_id,v.id FOR UPDATE OF v;
END;$fn$;
-- Invoke only after acquiring all catalogue locks. Ignore expired holds and the order's own hold.
CREATE OR REPLACE FUNCTION private.checkout_inventory_fits(p_order uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE at_time timestamptz:=clock_timestamp();
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.order_items WHERE order_id=p_order) AND NOT EXISTS (
    SELECT 1 FROM public.order_items i
    LEFT JOIN public.products p ON p.id=i.product_id
    LEFT JOIN public.product_variants v ON v.id=i.variant_id AND v.product_id=p.id
    WHERE i.order_id=p_order AND (
      p.id IS NULL OR p.status<>'active' OR p.currency<>'NGN' OR
      (i.variant_id IS NULL AND p.has_variants) OR
      (i.variant_id IS NOT NULL AND (NOT p.has_variants OR v.id IS NULL OR NOT v.is_active)) OR
      coalesce(CASE WHEN i.variant_id IS NULL THEN p.stock_quantity ELSE v.stock_quantity END,0) - coalesce((
        SELECT sum(r.quantity) FROM public.inventory_reservations r JOIN public.order_items j ON j.id=r.order_item_id
        WHERE j.product_id=i.product_id AND j.variant_id IS NOT DISTINCT FROM i.variant_id AND j.order_id<>p_order
          AND r.status='held' AND r.expires_at>at_time),0) < i.quantity));
END;$fn$;
REVOKE ALL ON FUNCTION private.lock_checkout_inventory(uuid),private.checkout_inventory_fits(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Public aggregate stock only, never exposes other customers' orders or reservations.
CREATE OR REPLACE FUNCTION public.checkout_available_stock(p_products uuid[])
RETURNS TABLE(product_id uuid,variant_id uuid,available integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  WITH catalogue AS (
    SELECT p.id AS pid,NULL::uuid AS vid,p.stock_quantity AS stock FROM public.products p
      WHERE p.id=ANY(p_products) AND NOT p.has_variants AND p.status='active' AND p.currency='NGN'
    UNION ALL
    SELECT p.id,v.id,v.stock_quantity FROM public.products p JOIN public.product_variants v ON v.product_id=p.id
      WHERE p.id=ANY(p_products) AND p.has_variants AND p.status='active' AND p.currency='NGN' AND v.is_active
  ), holds AS (
    SELECT i.product_id AS pid,i.variant_id AS vid,sum(r.quantity) AS qty FROM public.inventory_reservations r
    JOIN public.order_items i ON i.id=r.order_item_id
    WHERE i.product_id=ANY(p_products) AND r.status='held' AND r.expires_at>statement_timestamp()
    GROUP BY i.product_id,i.variant_id
  )
  SELECT c.pid,c.vid,greatest(0,c.stock-coalesce(h.qty,0))::integer FROM catalogue c
    LEFT JOIN holds h ON h.pid=c.pid AND h.vid IS NOT DISTINCT FROM c.vid
  WHERE cardinality(p_products) BETWEEN 1 AND 50;
$fn$;
REVOKE ALL ON FUNCTION public.checkout_available_stock(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_available_stock(uuid[]) TO anon,authenticated,service_role;

-- Expiry is effective immediately via the expires_at predicate; this optional sweep persists the label.
CREATE OR REPLACE FUNCTION public.expire_checkout_test_reservations() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE n integer;
BEGIN
  WITH candidates AS (SELECT r.id FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id JOIN public.orders o ON o.id=i.order_id
    WHERE o.inventory_managed AND r.status='held' AND r.expires_at<=clock_timestamp() ORDER BY r.expires_at,r.id LIMIT 500 FOR UPDATE OF r SKIP LOCKED)
  UPDATE public.inventory_reservations r SET status='expired' FROM candidates c WHERE r.id=c.id AND r.status='held' AND r.expires_at<=clock_timestamp();
  GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END;$fn$;
REVOKE ALL ON FUNCTION public.expire_checkout_test_reservations() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_checkout_test_reservations() TO service_role;

CREATE OR REPLACE FUNCTION public.begin_checkout_test_payment(p_user uuid,p_key uuid,p_order text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; t public.payments%ROWTYPE;
  cart public.customer_shopping%ROWTYPE; cart_rev bigint; expected_cart jsonb; actual_cart jsonb;
  hold_until timestamptz;
BEGIN
  SELECT * INTO o FROM public.orders WHERE checkout_key=p_key AND order_reference=p_order AND user_id IS NOT DISTINCT FROM p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF o.status<>'pending_payment' OR o.payment_status<>'unpaid' THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'INVENTORY_RETRY' USING ERRCODE='P0001'; END IF;
  -- Serialize the first attempt using the order row lock. Never create another attempt automatically.
  SELECT * INTO t FROM public.payments WHERE order_id=o.id ORDER BY created_at DESC,id LIMIT 1;
  IF FOUND THEN
    IF t.environment<>'test' OR t.status NOT IN ('pending','initialized') THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
    IF NOT o.inventory_managed OR NOT EXISTS (SELECT 1 FROM public.order_items i JOIN public.inventory_reservations r ON r.order_item_id=i.id WHERE i.order_id=o.id)
      OR EXISTS (SELECT 1 FROM public.order_items i LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id WHERE i.order_id=o.id AND (r.id IS NULL OR r.status<>'held' OR r.expires_at<=clock_timestamp())) THEN
      RAISE EXCEPTION 'RESERVATION_EXPIRED' USING ERRCODE='P0001';
    END IF;
    RETURN jsonb_build_object('created',false,'reference',t.provider_reference,'url',t.authorization_url,'status',t.status);
  END IF;
  -- Lock account cart before product rows, in the same order as order creation.
  IF p_user IS NOT NULL THEN
    SELECT * INTO cart FROM public.customer_shopping WHERE user_id=p_user FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',i.product_id,'variantId',i.variant_id,'quantity',i.quantity) ORDER BY i.product_id,i.variant_id),'[]'::jsonb) INTO expected_cart FROM public.order_items i WHERE i.order_id=o.id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',x."productId",'variantId',x."variantId",'quantity',x.quantity) ORDER BY x."productId",x."variantId"),'[]'::jsonb) INTO actual_cart FROM jsonb_to_recordset(cart.items) AS x("productId" uuid,"variantId" uuid,quantity integer);
    IF expected_cart IS DISTINCT FROM actual_cart THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    cart_rev:=cart.revision;
  END IF;
  PERFORM private.lock_checkout_inventory(o.id);
  IF NOT EXISTS (SELECT 1 FROM public.shipping_methods s WHERE s.id=o.shipping_method_id AND s.is_active AND s.fee_kobo=o.shipping_kobo AND s.currency=o.currency AND (s.destination_state IS NULL OR lower(btrim(s.destination_state))=lower(o.state) OR (o.state='FCT' AND lower(btrim(s.destination_state)) IN ('abuja','federal capital territory','fct abuja','abuja fct')))) THEN RAISE EXCEPTION 'DELIVERY_CHANGED' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id) OR EXISTS(
    SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id LEFT JOIN public.product_variants v ON v.id=i.variant_id AND v.product_id=p.id
    WHERE i.order_id=o.id AND (p.status<>'active' OR p.currency<>o.currency OR (i.variant_id IS NULL AND (p.has_variants OR p.price<>i.unit_price_kobo OR p.stock_quantity<i.quantity)) OR (i.variant_id IS NOT NULL AND (NOT p.has_variants OR v.id IS NULL OR NOT v.is_active OR v.price<>i.unit_price_kobo OR v.stock_quantity<i.quantity)))
  ) THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
  IF NOT private.checkout_inventory_fits(o.id) THEN RAISE EXCEPTION 'STOCK_UNAVAILABLE' USING ERRCODE='P0001'; END IF;
  hold_until:=clock_timestamp()+interval '15 minutes';
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at)
    SELECT i.id,i.quantity,'held',hold_until FROM public.order_items i WHERE i.order_id=o.id;
  UPDATE public.orders SET inventory_managed=true,inventory_cart_revision=cart_rev WHERE id=o.id;
  INSERT INTO public.payments(order_id,provider_reference,amount_kobo,currency,environment,status)
  VALUES(o.id,'NMTEST-'||replace(gen_random_uuid()::text,'-',''),o.total_kobo,o.currency,'test','pending') RETURNING * INTO t;
  RETURN jsonb_build_object('created',true,'reference',t.provider_reference,'email',o.contact_email,'amount',t.amount_kobo,'currency',t.currency);
END;$fn$;

CREATE OR REPLACE FUNCTION public.record_verified_test_payment(p_user uuid,p_key uuid,p_reference text,p_amount bigint,p_transaction text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; t public.payments%ROWTYPE; can_allocate boolean;
BEGIN
  SELECT o1.* INTO o FROM public.orders o1 JOIN public.payments t1 ON t1.order_id=o1.id WHERE t1.provider_reference=p_reference AND o1.checkout_key=p_key AND o1.user_id IS NOT DISTINCT FROM p_user FOR UPDATE OF o1;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO t FROM public.payments WHERE provider_reference=p_reference AND order_id=o.id FOR UPDATE;
  IF NOT FOUND OR t.environment<>'test' OR t.currency<>'NGN' OR t.amount_kobo IS DISTINCT FROM p_amount OR o.total_kobo IS DISTINCT FROM p_amount OR p_transaction IS NULL OR (p_transaction !~ '^[0-9]{1,20}$' OR p_transaction ~ '^0+$') THEN RETURN false; END IF;
  IF t.status='success' THEN RETURN t.provider_transaction_id=p_transaction AND o.payment_status IN ('review_required','paid'); END IF;
  IF t.status NOT IN ('pending','initialized') OR o.status<>'pending_payment' OR o.payment_status<>'unpaid' THEN RETURN false; END IF;
  UPDATE public.payments SET status='success',provider_transaction_id=p_transaction,verified_at=now(),authorization_url=NULL WHERE id=t.id;
  -- Historical payments never acquire or consume inventory retroactively.
  IF NOT o.inventory_managed THEN
    UPDATE public.orders SET payment_status='review_required' WHERE id=o.id;
    RETURN true;
  END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'INVENTORY_RETRY' USING ERRCODE='P0001'; END IF;
  IF o.user_id IS NOT NULL THEN PERFORM 1 FROM public.customer_shopping WHERE user_id=o.user_id FOR UPDATE; END IF;
  PERFORM private.lock_checkout_inventory(o.id);
  -- Expired reservations can be reacquired only if other customers' holds are protected.
  can_allocate:=private.checkout_inventory_fits(o.id) AND NOT EXISTS (
    SELECT 1 FROM public.order_items i LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id
    WHERE i.order_id=o.id AND (r.id IS NULL OR r.quantity<>i.quantity OR r.status NOT IN ('held','expired')));
  IF NOT can_allocate THEN
    UPDATE public.inventory_reservations r SET status=CASE WHEN r.expires_at<=clock_timestamp() THEN 'expired' ELSE 'released' END
      FROM public.order_items i WHERE r.order_item_id=i.id AND i.order_id=o.id AND r.status='held';
    UPDATE public.orders SET payment_status='review_required' WHERE id=o.id;
    RETURN true;
  END IF;
  UPDATE public.products p SET stock_quantity=p.stock_quantity-i.quantity FROM public.order_items i
    WHERE i.order_id=o.id AND i.variant_id IS NULL AND p.id=i.product_id;
  UPDATE public.product_variants v SET stock_quantity=v.stock_quantity-i.quantity FROM public.order_items i
    WHERE i.order_id=o.id AND i.variant_id=v.id AND v.product_id=i.product_id;
  UPDATE public.inventory_reservations r SET status='consumed' FROM public.order_items i WHERE r.order_item_id=i.id AND i.order_id=o.id;
  UPDATE public.orders SET status='confirmed',payment_status='paid',paid_at=now(),inventory_finalized_at=now() WHERE id=o.id;
  -- Never erase newer cart changes. If the revision changed, keep the cart for the customer.
  IF o.user_id IS NOT NULL AND o.inventory_cart_revision IS NOT NULL THEN
    UPDATE public.customer_shopping SET items='[]'::jsonb,revision=revision+1,updated_at=now()
      WHERE user_id=o.user_id AND revision=o.inventory_cart_revision;
  END IF;
  RETURN true;
END;$fn$;

REVOKE ALL ON FUNCTION public.begin_checkout_test_payment(uuid,uuid,text),public.record_verified_test_payment(uuid,uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_checkout_test_payment(uuid,uuid,text),public.record_verified_test_payment(uuid,uuid,text,bigint,text) TO service_role;
COMMIT;
