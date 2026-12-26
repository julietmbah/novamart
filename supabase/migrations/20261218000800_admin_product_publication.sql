-- Phase 7.4.6. Product visibility only; no direct writes, deletion or RLS changes.
BEGIN;

CREATE OR REPLACE FUNCTION novamart_admin.product_publication_snapshot(p_id uuid, p_now timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  p public.products%ROWTYPE;
  v_details boolean;
  v_category boolean;
  v_image boolean;
  v_pricing boolean;
  v_active integer;
  v_held bigint;
  v_available bigint;
  v_version text;
BEGIN
  SELECT * INTO p FROM public.products WHERE id=p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_details:=p.name ~ '[^[:space:]]' AND p.description ~ '[^[:space:]]'
    AND char_length(btrim(p.name)) BETWEEN 2 AND 200
    AND char_length(btrim(p.description)) BETWEEN 1 AND 5000
    AND p.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND btrim(p.sku)<>'';
  v_category:=EXISTS(SELECT 1 FROM public.categories c WHERE c.id=p.category_id AND c.is_active)
    AND (p.subcategory_id IS NULL OR EXISTS(SELECT 1 FROM public.subcategories s
      WHERE s.id=p.subcategory_id AND s.category_id=p.category_id AND s.is_active));
  -- Primary photo must be an allowed legacy URL or an attached, existing managed object.
  -- A remote CDN's actual availability is not guaranteed by this database check.
  v_image:=EXISTS(SELECT 1 FROM public.product_images i WHERE i.product_id=p.id
    AND i.is_primary AND i.alt_text ~ '[^[:space:]]' AND (
      i.image_url ~ '^https://cdn[.]dummyjson[.]com/product-images/[^[:space:]]+$'
      OR EXISTS (SELECT 1 FROM novamart_admin.product_image_objects o
        JOIN storage.objects so ON so.bucket_id='novamart-product-images' AND so.name=o.path
        WHERE o.product_id=p.id AND o.state='attached'
          AND i.image_url='/api/catalogue/images/'||o.path
          AND o.path ~ ('^'||p.id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$'))
    ));
  SELECT count(*) INTO v_active FROM public.product_variants v WHERE v.product_id=p.id AND v.is_active;
  v_pricing:=p.currency='NGN' AND p.price>0 AND
    CASE WHEN p.has_variants THEN v_active>0 AND p.stock_quantity=0
      AND NOT EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id AND v.is_active
        AND (v.price<=0 OR EXISTS(SELECT 1 FROM jsonb_each_text(v.options) e WHERE btrim(e.value)='')))
      AND NOT EXISTS(SELECT 1 FROM public.product_variants a JOIN public.product_variants b
        ON b.product_id=a.product_id AND a.id<b.id
        WHERE a.product_id=p.id AND a.is_active AND b.is_active AND (
          NOT (a.options ?& ARRAY(SELECT jsonb_object_keys(b.options))) OR
          NOT (b.options ?& ARRAY(SELECT jsonb_object_keys(a.options))) OR
          (a.options ? 'size' AND a.size_system IS DISTINCT FROM b.size_system)
          OR (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(a.options) e)
            = (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(b.options) e)))
    ELSE NOT EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id) END;
  -- Count all unexpired holds, including any legacy/inactive variant holds.
  SELECT coalesce(sum(r.quantity),0) INTO v_held
    FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
    WHERE i.product_id=p.id AND r.status='held' AND r.expires_at>p_now;
  IF p.has_variants THEN
    SELECT coalesce(sum(greatest(0,v.stock_quantity-novamart_admin.product_held_units(p.id,v.id,p_now))),0)
      INTO v_available FROM public.product_variants v WHERE v.product_id=p.id AND v.is_active;
  ELSE
    v_available:=greatest(0,p.stock_quantity-novamart_admin.product_held_units(p.id,NULL,p_now));
  END IF;
  -- Bind the confirmation to the actual product, gallery, inventory and readiness.
  -- Clock-dependent holds are checked again on every write, not part of the token.
  v_version:=md5(jsonb_build_array(to_jsonb(p),novamart_admin.product_inventory_snapshot(p.id),
    novamart_admin.product_image_rows(p.id),v_details,v_category,v_image,v_pricing)::text);
  RETURN jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'slug',p.slug,'status',p.status,'version',v_version,
    'checks',jsonb_build_object('details',v_details,'category',v_category,'image',v_image,'pricing',v_pricing),
    'available',v_available,'held',v_held,'hasVariants',p.has_variants,'activeVariants',v_active);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_get_product_publication(p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_DENIED' USING ERRCODE='42501';
  END IF;
  RETURN novamart_admin.product_publication_snapshot(p_product_id,statement_timestamp());
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_change_product_status(
  p_product_id uuid,p_expected_version text,p_action text
)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  p public.products%ROWTYPE;
  v_state jsonb;
  v_next text;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_DENIED' USING ERRCODE='42501';
  END IF;
  IF p_product_id IS NULL OR p_expected_version IS NULL OR p_expected_version !~ '^[0-9a-f]{32}$'
      OR p_action IS NULL OR p_action NOT IN ('publish','unpublish','archive','restore') THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_INVALID' USING ERRCODE='22023';
  END IF;
  -- The hold check must see reservations committed while waiting for parent locks.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_STALE' USING ERRCODE='40001';
  END IF;
  -- Same parent-first serialization used by checkout, variant and image writes.
  SELECT * INTO p FROM public.products WHERE id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PUBLICATION_MISSING' USING ERRCODE='P0002'; END IF;
  PERFORM 1 FROM public.product_variants v WHERE v.product_id=p.id ORDER BY v.id FOR UPDATE;
  -- Protect category readiness until publication commits.
  PERFORM 1 FROM public.categories c WHERE c.id=p.category_id FOR SHARE;
  IF p.subcategory_id IS NOT NULL THEN
    PERFORM 1 FROM public.subcategories s WHERE s.id=p.subcategory_id AND s.category_id=p.category_id FOR SHARE;
  END IF;
  v_state:=novamart_admin.product_publication_snapshot(p.id,clock_timestamp());
  IF v_state->>'version' IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_STALE' USING ERRCODE='40001';
  END IF;
  v_next:=CASE
    WHEN p_action='publish' AND p.status='draft' THEN 'active'
    WHEN p_action='unpublish' AND p.status='active' THEN 'draft'
    WHEN p_action='archive' AND p.status IN ('active','draft') THEN 'archived'
    WHEN p_action='restore' AND p.status='archived' THEN 'draft'
    ELSE NULL END;
  IF v_next IS NULL THEN RAISE EXCEPTION 'ADMIN_PUBLICATION_TRANSITION' USING ERRCODE='22023'; END IF;
  IF p_action='publish' AND v_state->'checks' IS DISTINCT FROM
    '{"details":true,"category":true,"image":true,"pricing":true}'::jsonb THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_NOT_READY' USING ERRCODE='22023';
  END IF;
  IF p_action IN ('unpublish','archive') AND (v_state->>'held')::bigint>0 THEN
    RAISE EXCEPTION 'ADMIN_PUBLICATION_HELD' USING ERRCODE='22023';
  END IF;
  -- No stock, images, SKU, variants, cart, order or payment mutations.
  UPDATE public.products SET status=v_next WHERE id=p.id;
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),'product_'||p_action||':'||p.id::text);
  RETURN novamart_admin.product_publication_snapshot(p.id,clock_timestamp());
END;
$fn$;

REVOKE ALL ON FUNCTION novamart_admin.product_publication_snapshot(uuid,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_get_product_publication(uuid),public.admin_change_product_status(uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_product_publication(uuid),public.admin_change_product_status(uuid,text,text)
  TO authenticated;

COMMENT ON FUNCTION public.admin_change_product_status(uuid,text,text) IS
  'Authorized versioned lifecycle transitions with publication readiness, active hold protection, and atomic audit event.';
COMMIT;
