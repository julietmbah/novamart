-- Phase 8.3.1: system-allocated, immutable tracking references.
-- Existing shipments and all previous revisions are intentionally untouched.
BEGIN;

-- Protect identifiers even against an accidental direct UPDATE by a privileged writer.
CREATE FUNCTION novamart_admin.guard_order_fulfilment_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $guard$
BEGIN
  IF NEW.order_id IS DISTINCT FROM OLD.order_id OR NEW.tracking_reference IS DISTINCT FROM OLD.tracking_reference THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_TRACKING_IMMUTABLE' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;$guard$;
REVOKE ALL ON FUNCTION novamart_admin.guard_order_fulfilment_identity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_order_fulfilment_identity
  BEFORE UPDATE OF order_id,tracking_reference ON novamart_admin.order_fulfilment
  FOR EACH ROW EXECUTE FUNCTION novamart_admin.guard_order_fulfilment_identity();
CREATE INDEX order_fulfilment_history_tracking_idx ON novamart_admin.order_fulfilment_history(tracking_reference);

-- Remove the manual-input RPC signature, not its tables or records.
DROP FUNCTION public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,text,date);
CREATE FUNCTION public.admin_save_order_fulfilment(p_order_id uuid,p_expected_status text,p_expected_updated_at timestamptz,
  p_expected_revision integer,p_provider text,p_estimated_delivery date)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; f novamart_admin.order_fulfilment%ROWTYPE; v_role text;
  v_revision integer; v_now timestamptz; v_today date; v_tracking text; v_try integer; v_allocated boolean:=false;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('orders.manage') THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL OR p_expected_status IS NULL OR p_expected_status NOT IN ('confirmed','processing','shipped') OR p_expected_updated_at IS NULL OR NOT isfinite(p_expected_updated_at)
    OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 999999
    OR p_provider IS NULL OR p_provider NOT IN ('novamart_demo','courier_demo','collection_demo')
    OR p_estimated_delivery IS NULL OR NOT isfinite(p_estimated_delivery) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_STALE' USING ERRCODE='40001';
  END IF;
  -- Same order lock as checkout and status changes; re-evaluate after waiting.
  SELECT * INTO o FROM public.orders WHERE id=p_order_id AND currency='NGN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_FULFILMENT_MISSING' USING ERRCODE='P0002'; END IF;
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('orders.manage') THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT role INTO v_role FROM novamart_admin.members WHERE user_id=auth.uid() AND active;
  IF v_role IS NULL OR v_role NOT IN ('super_admin','store_admin','order_manager') THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO f FROM novamart_admin.order_fulfilment WHERE order_id=o.id;
  IF o.status IS DISTINCT FROM p_expected_status OR o.updated_at IS DISTINCT FROM p_expected_updated_at OR coalesce(f.revision,0)<>p_expected_revision THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_STALE' USING ERRCODE='40001';
  END IF;
  IF NOT coalesce(novamart_admin.order_status_eligibility(o.id)->>'nextStatus' IN ('processing','shipped','delivered'),false) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_BLOCKED' USING ERRCODE='22023';
  END IF;
  v_now:=clock_timestamp(); v_today:=(v_now AT TIME ZONE 'Africa/Lagos')::date;
  IF p_estimated_delivery NOT BETWEEN v_today AND v_today+90 THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_INVALID_DATE' USING ERRCODE='22023';
  END IF;
  IF f.revision IS NOT NULL AND (f.provider,f.estimated_delivery)
      IS NOT DISTINCT FROM (p_provider,p_estimated_delivery) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_NO_CHANGE' USING ERRCODE='22023';
  END IF;
  v_revision:=p_expected_revision+1;
  -- Never modify order, items, checkout delivery snapshot, payments or stock.
  IF f.revision IS NULL THEN
    -- Allocate only after permission, eligibility, date and revision checks.
    -- The unique index arbitrates concurrent inserts for different orders.
    -- Retired Phase 8.3 manual references are also never reassigned.
    FOR v_try IN 1..10 LOOP
      v_tracking:='NM-TRK-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
      IF EXISTS(SELECT 1 FROM novamart_admin.order_fulfilment_history WHERE tracking_reference=v_tracking) THEN CONTINUE; END IF;
      INSERT INTO novamart_admin.order_fulfilment(order_id,provider,tracking_reference,estimated_delivery,revision,updated_at)
        VALUES(o.id,p_provider,v_tracking,p_estimated_delivery,v_revision,v_now)
        ON CONFLICT(tracking_reference) DO NOTHING;
      IF FOUND THEN v_allocated:=true; EXIT; END IF;
    END LOOP;
    IF NOT v_allocated THEN RAISE EXCEPTION 'ADMIN_FULFILMENT_TRACKING_ALLOCATION_FAILED' USING ERRCODE='23505'; END IF;
  ELSE
    v_tracking:=f.tracking_reference;
    UPDATE novamart_admin.order_fulfilment SET provider=p_provider,estimated_delivery=p_estimated_delivery,
      revision=v_revision,updated_at=v_now WHERE order_id=o.id;
  END IF;
  INSERT INTO novamart_admin.order_fulfilment_history(order_id,revision,actor_id,actor_role,provider,tracking_reference,estimated_delivery,created_at)
    VALUES(o.id,v_revision,auth.uid(),v_role,p_provider,v_tracking,p_estimated_delivery,v_now);
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),'order_fulfilment_saved:'||o.id::text||':'||v_revision::text);
  RETURN true;
END;$fn$;

REVOKE ALL ON FUNCTION public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,date) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
