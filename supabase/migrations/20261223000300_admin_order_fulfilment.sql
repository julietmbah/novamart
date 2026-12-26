-- Phase 8.3: additive, simulated fulfilment metadata. Existing order state is authoritative.
BEGIN;
CREATE TABLE novamart_admin.order_fulfilment (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('novamart_demo','courier_demo','collection_demo')),
  tracking_reference text NOT NULL UNIQUE CHECK (tracking_reference ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  estimated_delivery date NOT NULL CHECK (isfinite(estimated_delivery)),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000000),
  updated_at timestamptz NOT NULL
);
CREATE TABLE novamart_admin.order_fulfilment_history (
  order_id uuid NOT NULL REFERENCES novamart_admin.order_fulfilment(order_id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000000),
  actor_id uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('super_admin','store_admin','order_manager')),
  provider text NOT NULL CHECK (provider IN ('novamart_demo','courier_demo','collection_demo')),
  tracking_reference text NOT NULL CHECK (tracking_reference ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  estimated_delivery date NOT NULL CHECK (isfinite(estimated_delivery)),
  created_at timestamptz NOT NULL,
  PRIMARY KEY(order_id,revision)
);
ALTER TABLE novamart_admin.order_fulfilment ENABLE ROW LEVEL SECURITY;
ALTER TABLE novamart_admin.order_fulfilment_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON novamart_admin.order_fulfilment,novamart_admin.order_fulfilment_history FROM PUBLIC,anon,authenticated,service_role;

-- One coherent snapshot of the recorded status, permission, metadata and history.
CREATE FUNCTION public.admin_get_order_fulfilment(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE m jsonb; f jsonb; h jsonb; v_edit boolean;
BEGIN
  m:=public.admin_get_order_management(p_order_id);
  IF m IS NULL THEN RETURN NULL; END IF;
  v_edit:=coalesce(m->'control'->>'nextStatus' IN ('processing','shipped','delivered'),false)
    AND public.admin_has_permission('orders.manage');
  SELECT jsonb_build_object('provider',s.provider,'trackingReference',s.tracking_reference,
    'estimatedDelivery',s.estimated_delivery,'revision',s.revision,'updatedAt',s.updated_at)
    INTO f FROM novamart_admin.order_fulfilment s WHERE s.order_id=p_order_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('provider',s.provider,'trackingReference',s.tracking_reference,
    'estimatedDelivery',s.estimated_delivery,'revision',s.revision,'actorRole',s.actor_role,'at',s.created_at)
    ORDER BY s.revision DESC),'[]'::jsonb) INTO h
    FROM (SELECT * FROM novamart_admin.order_fulfilment_history WHERE order_id=p_order_id ORDER BY revision DESC LIMIT 25) s;
  RETURN jsonb_build_object('management',m,'shipment',f,'history',h,'canEdit',v_edit,
    'today',(statement_timestamp() AT TIME ZONE 'Africa/Lagos')::date);
END;$fn$;

CREATE FUNCTION public.admin_save_order_fulfilment(p_order_id uuid,p_expected_status text,p_expected_updated_at timestamptz,
  p_expected_revision integer,p_provider text,p_tracking_reference text,p_estimated_delivery date)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; f novamart_admin.order_fulfilment%ROWTYPE; v_role text;
  v_revision integer; v_now timestamptz; v_today date;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('orders.manage') THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_MANAGE_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL OR p_expected_status IS NULL OR p_expected_status NOT IN ('confirmed','processing','shipped') OR p_expected_updated_at IS NULL OR NOT isfinite(p_expected_updated_at)
    OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 999999
    OR p_provider IS NULL OR p_provider NOT IN ('novamart_demo','courier_demo','collection_demo')
    OR p_tracking_reference IS NULL OR p_tracking_reference !~ '^[A-Z0-9][A-Z0-9-]{2,39}$'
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
  IF f.revision IS NOT NULL AND (f.provider,f.tracking_reference,f.estimated_delivery)
      IS NOT DISTINCT FROM (p_provider,p_tracking_reference,p_estimated_delivery) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_NO_CHANGE' USING ERRCODE='22023';
  END IF;
  v_revision:=p_expected_revision+1;
  -- Never modify order, items, checkout delivery snapshot, payments or stock.
  INSERT INTO novamart_admin.order_fulfilment(order_id,provider,tracking_reference,estimated_delivery,revision,updated_at)
    VALUES(o.id,p_provider,p_tracking_reference,p_estimated_delivery,v_revision,v_now)
    ON CONFLICT(order_id) DO UPDATE SET provider=excluded.provider,tracking_reference=excluded.tracking_reference,
      estimated_delivery=excluded.estimated_delivery,revision=excluded.revision,updated_at=excluded.updated_at;
  INSERT INTO novamart_admin.order_fulfilment_history(order_id,revision,actor_id,actor_role,provider,tracking_reference,estimated_delivery,created_at)
    VALUES(o.id,v_revision,auth.uid(),v_role,p_provider,p_tracking_reference,p_estimated_delivery,v_now);
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),'order_fulfilment_saved:'||o.id::text||':'||v_revision::text);
  RETURN true;
END;$fn$;

-- Staff-only list. Restrict to paid orders on the fulfilment lifecycle; do not
-- claim that legacy/inconsistent payments are eligible for write actions.
CREATE FUNCTION public.admin_list_order_fulfilment(p_query text,p_status text,p_tracking text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_total bigint; v_page integer; v_pages bigint; v_rows jsonb; v_counts jsonb; q text;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT
    (public.admin_has_permission('orders.read') OR public.admin_has_permission('orders.manage')) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_query IS NULL OR char_length(p_query)>100 OR p_query<>btrim(p_query) OR p_query ~ '[[:cntrl:]]'
    OR p_status IS NULL OR p_status NOT IN ('all','confirmed','processing','shipped','delivered')
    OR p_tracking IS NULL OR p_tracking NOT IN ('all','recorded','missing')
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000 OR p_page_size IS NULL OR p_page_size NOT IN (10,20,50) THEN
    RAISE EXCEPTION 'ADMIN_FULFILMENT_INVALID_FILTER' USING ERRCODE='22023';
  END IF;
  q:=lower(p_query);
  SELECT jsonb_build_object('confirmed',count(*) FILTER (WHERE status='confirmed'),
    'processing',count(*) FILTER (WHERE status='processing'),'shipped',count(*) FILTER (WHERE status='shipped'),
    'delivered',count(*) FILTER (WHERE status='delivered'))
    INTO v_counts FROM public.orders WHERE currency='NGN' AND payment_status='paid' AND status IN ('confirmed','processing','shipped','delivered');
  SELECT count(*) INTO v_total FROM public.orders o LEFT JOIN novamart_admin.order_fulfilment f ON f.order_id=o.id
    WHERE o.currency='NGN' AND o.payment_status='paid' AND o.status IN ('confirmed','processing','shipped','delivered')
      AND (p_status='all' OR o.status=p_status)
      AND (p_tracking='all' OR (p_tracking='recorded' AND f.order_id IS NOT NULL) OR (p_tracking='missing' AND f.order_id IS NULL))
      AND (q='' OR strpos(lower(o.order_reference),q)>0 OR strpos(lower(coalesce(f.tracking_reference,'')),q)>0
        OR strpos(lower(o.state),q)>0);
  v_pages:=greatest(1,ceil(v_total::numeric/p_page_size)::bigint);
  v_page:=least(p_page,v_pages)::integer;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reference',r.order_reference,'status',r.status,
    'state',r.state,'createdAt',r.created_at,'provider',r.provider,
    'trackingReference',r.tracking_reference,'estimatedDelivery',r.estimated_delivery)
    ORDER BY r.created_at DESC,r.id DESC),'[]'::jsonb) INTO v_rows
    FROM (SELECT o.id,o.order_reference,o.status,o.state,o.created_at,f.provider,f.tracking_reference,f.estimated_delivery
      FROM public.orders o LEFT JOIN novamart_admin.order_fulfilment f ON f.order_id=o.id
      WHERE o.currency='NGN' AND o.payment_status='paid' AND o.status IN ('confirmed','processing','shipped','delivered')
      AND (p_status='all' OR o.status=p_status)
      AND (p_tracking='all' OR (p_tracking='recorded' AND f.order_id IS NOT NULL) OR (p_tracking='missing' AND f.order_id IS NULL))
      AND (q='' OR strpos(lower(o.order_reference),q)>0 OR strpos(lower(coalesce(f.tracking_reference,'')),q)>0
        OR strpos(lower(o.state),q)>0)
      ORDER BY o.created_at DESC,o.id DESC LIMIT p_page_size OFFSET ((v_page-1)::bigint*p_page_size)) r;
  RETURN jsonb_build_object('counts',v_counts,'total',v_total,'page',v_page,'pages',v_pages,'pageSize',p_page_size,'rows',v_rows);
END;$fn$;
REVOKE ALL ON FUNCTION public.admin_get_order_fulfilment(uuid),
 public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,text,date),
 public.admin_list_order_fulfilment(text,text,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_order_fulfilment(uuid),
 public.admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,text,date),
 public.admin_list_order_fulfilment(text,text,text,integer,integer) TO authenticated;
COMMIT;
