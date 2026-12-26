-- Phase 8.2: test-mode status management. Apply after 8.1.
-- Existing orders, checkout, payment and stock are unchanged by this migration.
BEGIN;

CREATE TABLE novamart_admin.order_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL, -- preserve historical attribution even if staff are deleted
  actor_role text NOT NULL CHECK (actor_role IN ('super_admin','store_admin','product_manager','order_manager','finance_manager','customer_support','analyst')),
  previous_status text NOT NULL,
  new_status text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (
    (previous_status='confirmed' AND new_status='processing' AND reason='preparing_order') OR
    (previous_status='processing' AND new_status='shipped' AND reason='dispatch_recorded') OR
    (previous_status='shipped' AND new_status='delivered' AND reason='delivery_confirmed') OR
    (previous_status='pending_payment' AND new_status='cancelled' AND reason IN ('customer_requested','duplicate_order','checkout_abandoned'))
  )
);
CREATE INDEX admin_order_status_history_order_idx ON novamart_admin.order_status_history(order_id,id DESC);
ALTER TABLE novamart_admin.order_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON novamart_admin.order_status_history FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON SEQUENCE novamart_admin.order_status_history_id_seq FROM PUBLIC,anon,authenticated,service_role;

-- Private, shared eligibility calculation. Never expose provider data.
-- Called by the read RPC and AGAIN by the write RPC after taking the order lock.
CREATE FUNCTION novamart_admin.order_status_eligibility(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; v_next text; v_blocker text; v_attempts bigint; v_verified bigint;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id=p_order_id AND currency='NGN';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF o.status IN ('cancelled','expired','delivered') THEN
    v_blocker:='terminal';
  ELSIF o.status='pending_payment' THEN
    -- Never cancel when a potentially payable Paystack attempt exists, even if
    -- it is expired/failed. Late callbacks and refunds need a separate workflow.
    IF o.payment_status<>'unpaid' OR o.paid_at IS NOT NULL THEN
      v_blocker:='payment_review';
    ELSIF EXISTS (SELECT 1 FROM public.payments WHERE order_id=o.id) THEN
      v_blocker:='payment_attempt';
    ELSIF o.inventory_managed OR o.inventory_finalized_at IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.order_items i JOIN public.inventory_reservations r ON r.order_item_id=i.id WHERE i.order_id=o.id
    ) THEN
      v_blocker:='inventory_review';
    ELSE v_next:='cancelled';
    END IF;
  ELSIF o.status IN ('confirmed','processing','shipped') THEN
    IF o.payment_status<>'paid' OR o.paid_at IS NULL THEN v_blocker:='payment_review';
    ELSE
      SELECT count(*),count(*) FILTER (WHERE environment='test' AND status='success'
        AND amount_kobo=o.total_kobo AND currency=o.currency AND verified_at IS NOT NULL
        AND provider_transaction_id ~ '^[0-9]{1,20}$' AND provider_transaction_id !~ '^0+$')
      INTO v_attempts,v_verified FROM public.payments WHERE order_id=o.id;
      IF v_attempts<>1 OR v_verified<>1 THEN v_blocker:='payment_review';
      ELSIF NOT o.inventory_managed OR o.inventory_finalized_at IS NULL OR
        NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id=o.id) OR
        (SELECT coalesce(sum(i.line_total_kobo),0) FROM public.order_items i WHERE i.order_id=o.id)<>o.subtotal_kobo OR
        EXISTS (SELECT 1 FROM public.order_items i LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id
          WHERE i.order_id=o.id AND (r.id IS NULL OR r.status<>'consumed' OR r.quantity<>i.quantity))
      THEN v_blocker:='inventory_review';
      ELSE v_next:=CASE o.status WHEN 'confirmed' THEN 'processing' WHEN 'processing' THEN 'shipped' ELSE 'delivered' END;
      END IF;
    END IF;
  ELSE v_blocker:='terminal';
  END IF;
  RETURN jsonb_build_object('nextStatus',v_next,'blocker',v_blocker);
END;$fn$;
REVOKE ALL ON FUNCTION novamart_admin.order_status_eligibility(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Single coherent read snapshot; Phase 8.1 detail RPC/projection remains intact.
-- Support can read structured history, but cannot receive mutation controls.
CREATE FUNCTION public.admin_get_order_management(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_detail jsonb; v_eligibility jsonb; v_history jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT
    (public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage')) THEN
    RAISE EXCEPTION 'ADMIN_ORDER_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  v_detail:=public.admin_get_order_detail(p_order_id);
  IF v_detail IS NULL THEN RETURN NULL; END IF;
  IF public.admin_has_permission('orders.manage') THEN
    v_eligibility:=novamart_admin.order_status_eligibility(p_order_id);
  ELSE v_eligibility:='{"nextStatus":null,"blocker":"read_only"}'::jsonb;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('from',h.previous_status,'to',h.new_status,
    'reason',h.reason,'actorRole',h.actor_role,'at',h.created_at) ORDER BY h.id DESC),'[]'::jsonb)
    INTO v_history FROM (SELECT * FROM novamart_admin.order_status_history WHERE order_id=p_order_id ORDER BY id DESC LIMIT 100) h;
  RETURN jsonb_build_object('detail',v_detail,'control',v_eligibility,'history',v_history);
END;$fn$;

CREATE FUNCTION public.admin_change_order_status(
  p_order_id uuid,p_expected_status text,p_expected_updated_at timestamptz,p_next_status text,p_reason text
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; v_eligibility jsonb; v_actor_role text;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('orders.manage') THEN
    RAISE EXCEPTION 'ADMIN_ORDER_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL OR p_expected_status IS NULL OR p_expected_status NOT IN ('pending_payment','confirmed','processing','shipped')
    OR p_expected_updated_at IS NULL OR NOT isfinite(p_expected_updated_at)
    OR p_next_status IS NULL OR p_next_status NOT IN ('processing','shipped','delivered','cancelled')
    OR p_reason IS NULL OR p_reason NOT IN ('preparing_order','dispatch_recorded','delivery_confirmed',
      'customer_requested','duplicate_order','checkout_abandoned') THEN
    RAISE EXCEPTION 'ADMIN_ORDER_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'ADMIN_ORDER_STALE' USING ERRCODE='40001';
  END IF;
  -- This is the SAME lock acquired by begin_checkout_test_payment and
  -- record_verified_test_payment. No stock locks or stock mutations needed.
  SELECT * INTO o FROM public.orders WHERE id=p_order_id AND currency='NGN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_ORDER_MISSING' USING ERRCODE='P0002'; END IF;
  -- Recheck after waiting. A revoked session/changed membership cannot proceed.
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('orders.manage') THEN
    RAISE EXCEPTION 'ADMIN_ORDER_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT role INTO v_actor_role FROM novamart_admin.members WHERE user_id=auth.uid() AND active;
  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'ADMIN_ORDER_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF o.status IS DISTINCT FROM p_expected_status OR o.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'ADMIN_ORDER_STALE' USING ERRCODE='40001';
  END IF;
  v_eligibility:=novamart_admin.order_status_eligibility(o.id);
  IF v_eligibility->>'nextStatus' IS DISTINCT FROM p_next_status THEN
    RAISE EXCEPTION 'ADMIN_ORDER_TRANSITION_BLOCKED' USING ERRCODE='22023';
  END IF;
  IF NOT (
    (p_next_status='processing' AND p_reason='preparing_order') OR
    (p_next_status='shipped' AND p_reason='dispatch_recorded') OR
    (p_next_status='delivered' AND p_reason='delivery_confirmed') OR
    (p_next_status='cancelled' AND p_reason IN ('customer_requested','duplicate_order','checkout_abandoned'))
  ) THEN RAISE EXCEPTION 'ADMIN_ORDER_INVALID_REASON' USING ERRCODE='22023'; END IF;

  -- Only status and the existing timestamp trigger change. Preserve payment,
  -- order snapshots, cart, catalogue quantities and all reservations.
  UPDATE public.orders SET status=p_next_status WHERE id=o.id;
  INSERT INTO novamart_admin.order_status_history(order_id,actor_id,actor_role,previous_status,new_status,reason)
    VALUES(o.id,auth.uid(),v_actor_role,o.status,p_next_status,p_reason);
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),'order_status_changed:'||o.id::text||':'||o.status||':'||p_next_status||':'||p_reason);
  RETURN true;
END;$fn$;

REVOKE ALL ON FUNCTION public.admin_get_order_management(uuid),
  public.admin_change_order_status(uuid,text,timestamptz,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_order_management(uuid),
  public.admin_change_order_status(uuid,text,timestamptz,text,text) TO authenticated;
COMMENT ON FUNCTION public.admin_change_order_status(uuid,text,timestamptz,text,text) IS
  'Audited staff-only, compare-and-set, forward-only test order status transitions. Does not alter payment or inventory.';
COMMIT;
