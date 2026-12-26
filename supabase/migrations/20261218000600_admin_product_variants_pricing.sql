-- Phase 7.4.5: reservation-aware pricing and product options. No direct writes or RLS changes.
BEGIN;
CREATE OR REPLACE FUNCTION novamart_admin.product_inventory_snapshot(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT jsonb_build_object(
    'id',p.id,'name',p.name,'sku',p.sku,'status',p.status,'hasVariants',p.has_variants,
    'price',p.price,'compareAtPrice',p.compare_at_price,'stock',p.stock_quantity,
    'threshold',p.low_stock_threshold,
    'canConvert',p.status='draft' AND NOT p.has_variants
      AND NOT EXISTS (SELECT 1 FROM public.order_items i WHERE i.product_id=p.id)
      AND NOT EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id),
    'variants',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',v.id,'sku',v.sku,'options',v.options,'colourHex',v.colour_hex,'sizeSystem',v.size_system,
      'price',v.price,'compareAtPrice',v.compare_at_price,'stock',v.stock_quantity,'active',v.is_active,
      'identityLocked',p.status<>'draft' OR EXISTS (SELECT 1 FROM public.order_items i WHERE i.variant_id=v.id)
    ) ORDER BY v.sort_order,v.id) FROM public.product_variants v WHERE v.product_id=p.id),'[]'::jsonb))
  FROM public.products p WHERE p.id=p_id AND p.currency='NGN';
$fn$;
CREATE OR REPLACE FUNCTION novamart_admin.product_held_units(p_id uuid,p_variant uuid,p_now timestamptz)
RETURNS bigint LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT coalesce(sum(r.quantity),0)
  FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
  WHERE i.product_id=p_id AND i.variant_id IS NOT DISTINCT FROM p_variant
    AND r.status='held' AND r.expires_at>p_now;
$fn$;
CREATE OR REPLACE FUNCTION public.admin_get_product_inventory(p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_data jsonb;
  v_now timestamptz:=statement_timestamp();
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_DENIED' USING ERRCODE='42501';
  END IF;
  v_data:=novamart_admin.product_inventory_snapshot(p_product_id);
  IF v_data IS NULL THEN RETURN NULL; END IF;
  RETURN v_data || jsonb_build_object('version',md5(v_data::text),
    'baseHeld',novamart_admin.product_held_units(p_product_id,NULL,v_now),
    'variantHolds',coalesce((SELECT jsonb_agg(jsonb_build_object('id',v.id,'held',
      novamart_admin.product_held_units(p_product_id,v.id,v_now)))
      FROM public.product_variants v WHERE v.product_id=p_product_id),'[]'::jsonb));
END;
$fn$;
CREATE OR REPLACE FUNCTION public.admin_save_product_pricing(
  p_product_id uuid,p_expected_version text,p_price integer,p_compare_at_price integer,
  p_stock integer,p_threshold integer
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_product public.products%ROWTYPE;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_DENIED' USING ERRCODE='42501';
  END IF;
  -- Same parent-first lock order as checkout/payment stock changes.
  SELECT * INTO v_product FROM public.products WHERE id=p_product_id AND currency='NGN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_INVENTORY_MISSING' USING ERRCODE='P0002'; END IF;
  IF p_expected_version IS DISTINCT FROM md5(novamart_admin.product_inventory_snapshot(p_product_id)::text) THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_STALE' USING ERRCODE='40001';
  END IF;
  IF p_threshold IS NULL OR p_threshold<0 THEN RAISE EXCEPTION 'ADMIN_INVENTORY_INVALID' USING ERRCODE='22023'; END IF;
  IF v_product.has_variants THEN
    IF p_price IS NOT NULL OR p_compare_at_price IS NOT NULL OR p_stock IS NOT NULL THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_MODE' USING ERRCODE='22023';
    END IF;
    IF v_product.low_stock_threshold IS NOT DISTINCT FROM p_threshold THEN RETURN true; END IF;
    UPDATE public.products SET low_stock_threshold=p_threshold WHERE id=p_product_id;
  ELSE
    IF p_price IS NULL OR p_price<=0 OR p_stock IS NULL OR p_stock<0 OR
      (p_compare_at_price IS NOT NULL AND p_compare_at_price<=p_price) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_INVALID' USING ERRCODE='22023';
    END IF;
    IF p_stock<novamart_admin.product_held_units(p_product_id,NULL,clock_timestamp()) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_HELD' USING ERRCODE='22023';
    END IF;
    IF ROW(v_product.price,v_product.compare_at_price,v_product.stock_quantity,v_product.low_stock_threshold)
      IS NOT DISTINCT FROM ROW(p_price,p_compare_at_price,p_stock,p_threshold) THEN RETURN true; END IF;
    UPDATE public.products SET price=p_price,compare_at_price=p_compare_at_price,
      stock_quantity=p_stock,low_stock_threshold=p_threshold WHERE id=p_product_id;
  END IF;
  INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'product_pricing_updated:'||p_product_id::text);
  RETURN true;
END;
$fn$;
CREATE OR REPLACE FUNCTION public.admin_save_product_variant(
  p_product_id uuid,p_expected_version text,p_variant_id uuid,p_sku text,p_options jsonb,
  p_colour_hex text,p_size_system text,p_price integer,p_compare_at_price integer,p_stock integer,
  p_active boolean,p_convert boolean
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_new_id uuid;
  v_sku text;
  v_held bigint;
  v_identity_changed boolean;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_DENIED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_product FROM public.products WHERE id=p_product_id AND currency='NGN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_INVENTORY_MISSING' USING ERRCODE='P0002'; END IF;
  PERFORM 1 FROM public.product_variants WHERE product_id=p_product_id ORDER BY id FOR UPDATE;
  IF p_expected_version IS DISTINCT FROM md5(novamart_admin.product_inventory_snapshot(p_product_id)::text) THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_STALE' USING ERRCODE='40001';
  END IF;
  IF p_price IS NULL OR p_price<=0 OR p_stock IS NULL OR p_stock<0 OR p_active IS NULL OR p_convert IS NULL
    OR (p_compare_at_price IS NOT NULL AND p_compare_at_price<=p_price) THEN
    RAISE EXCEPTION 'ADMIN_INVENTORY_INVALID' USING ERRCODE='22023';
  END IF;
  IF NOT v_product.has_variants THEN
    IF p_variant_id IS NOT NULL OR NOT p_convert OR NOT p_active OR v_product.status<>'draft'
      OR p_stock<>v_product.stock_quantity OR EXISTS (SELECT 1 FROM public.order_items WHERE product_id=p_product_id)
      OR EXISTS (SELECT 1 FROM public.product_variants WHERE product_id=p_product_id) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_CONVERSION' USING ERRCODE='22023';
    END IF;
  ELSIF p_convert THEN RAISE EXCEPTION 'ADMIN_INVENTORY_MODE' USING ERRCODE='22023';
  END IF;
  IF p_variant_id IS NOT NULL THEN
    SELECT * INTO v_variant FROM public.product_variants WHERE id=p_variant_id AND product_id=p_product_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_INVENTORY_MISSING' USING ERRCODE='P0002'; END IF;
    v_held:=novamart_admin.product_held_units(p_product_id,p_variant_id,clock_timestamp());
    IF p_stock<v_held OR (NOT p_active AND v_held>0) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_HELD' USING ERRCODE='22023';
    END IF;
    IF v_product.status='active' AND v_variant.is_active AND NOT p_active AND NOT EXISTS (
      SELECT 1 FROM public.product_variants WHERE product_id=p_product_id AND id<>p_variant_id AND is_active
    ) THEN RAISE EXCEPTION 'ADMIN_VARIANT_LAST_ACTIVE' USING ERRCODE='22023'; END IF;
  ELSE
    IF (SELECT count(*) FROM public.product_variants WHERE product_id=p_product_id)>=200 THEN
      RAISE EXCEPTION 'ADMIN_VARIANT_LIMIT' USING ERRCODE='22023';
    END IF;
  END IF;
  v_identity_changed:=p_variant_id IS NULL OR ROW(v_variant.sku,v_variant.options,v_variant.colour_hex,v_variant.size_system)
    IS DISTINCT FROM ROW(p_sku,p_options,p_colour_hex,p_size_system);
  IF v_identity_changed THEN
    IF p_variant_id IS NOT NULL AND (v_product.status<>'draft' OR EXISTS (
      SELECT 1 FROM public.order_items WHERE variant_id=p_variant_id
    )) THEN RAISE EXCEPTION 'ADMIN_VARIANT_IDENTITY_LOCKED' USING ERRCODE='22023'; END IF;
    v_sku:=upper(btrim(p_sku));
    IF v_sku IS NULL OR v_sku !~ '^[A-Z0-9][A-Z0-9._-]{0,119}$'
      OR p_options IS NULL OR jsonb_typeof(p_options)<>'object' OR p_options='{}'::jsonb
      OR (p_colour_hex IS NOT NULL AND p_colour_hex !~ '^#[0-9A-Fa-f]{6}$')
      OR (p_size_system IS NOT NULL AND p_size_system NOT IN ('EU','UK','US','INT','BAG')) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_INVALID' USING ERRCODE='22023';
    END IF;
    IF (SELECT count(*) FROM jsonb_each(p_options))>6 OR EXISTS (
      SELECT 1 FROM jsonb_each(p_options) e WHERE e.key !~ '^[a-z][a-z0-9_]{0,29}$'
      OR jsonb_typeof(e.value)<>'string' OR char_length(btrim(e.value #>> '{}')) NOT BETWEEN 1 AND 80
      OR (e.value #>> '{}')<>btrim(e.value #>> '{}')
    ) OR (p_colour_hex IS NOT NULL AND NOT (p_options ? 'colour'))
      OR (p_size_system IS NOT NULL AND NOT (p_options ? 'size')) THEN
      RAISE EXCEPTION 'ADMIN_INVENTORY_INVALID' USING ERRCODE='22023';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('novamart-product-sku:'||v_sku,0));
    IF EXISTS (SELECT 1 FROM public.products WHERE upper(btrim(sku))=v_sku)
      OR EXISTS (SELECT 1 FROM public.product_variants WHERE upper(btrim(sku))=v_sku AND id IS DISTINCT FROM p_variant_id)
    THEN RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE='23505'; END IF;
    IF EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id=p_product_id AND v.id IS DISTINCT FROM p_variant_id
      AND (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(v.options) e)
        = (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(p_options) e))
    THEN RAISE EXCEPTION 'ADMIN_VARIANT_DUPLICATE_OPTIONS' USING ERRCODE='23505'; END IF;
  ELSE v_sku:=v_variant.sku;
  END IF;
  -- Every selectable option must share the same dimensions as the other active variants:
  -- the storefront requires one choice for each dimension.
  IF p_active AND (v_identity_changed OR NOT coalesce(v_variant.is_active,false)) AND EXISTS (
    SELECT 1 FROM public.product_variants v WHERE v.product_id=p_product_id AND v.id IS DISTINCT FROM p_variant_id AND v.is_active
      AND (NOT (v.options ?& ARRAY(SELECT jsonb_object_keys(p_options))) OR
           NOT (p_options ?& ARRAY(SELECT jsonb_object_keys(v.options)))
           OR (p_options ? 'size' AND v.size_system IS DISTINCT FROM p_size_system))
  ) THEN RAISE EXCEPTION 'ADMIN_VARIANT_DIMENSIONS' USING ERRCODE='22023'; END IF;
  IF p_variant_id IS NULL THEN
    INSERT INTO public.product_variants(product_id,sku,options,colour_hex,size_system,price,compare_at_price,stock_quantity,is_active,sort_order)
    VALUES(p_product_id,v_sku,p_options,p_colour_hex,p_size_system,p_price,p_compare_at_price,p_stock,p_active,
      coalesce((SELECT max(sort_order) FROM public.product_variants WHERE product_id=p_product_id),-1)+1)
    RETURNING id INTO v_new_id;
    IF p_convert THEN UPDATE public.products SET has_variants=true,stock_quantity=0 WHERE id=p_product_id; END IF;
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'product_variant_created:'||v_new_id::text);
  ELSE
    IF ROW(v_variant.sku,v_variant.options,v_variant.colour_hex,v_variant.size_system,v_variant.price,v_variant.compare_at_price,v_variant.stock_quantity,v_variant.is_active)
      IS NOT DISTINCT FROM ROW(v_sku,p_options,p_colour_hex,p_size_system,p_price,p_compare_at_price,p_stock,p_active)
    THEN RETURN true; END IF;
    UPDATE public.product_variants SET sku=v_sku,options=p_options,colour_hex=p_colour_hex,size_system=p_size_system,
      price=p_price,compare_at_price=p_compare_at_price,stock_quantity=p_stock,is_active=p_active WHERE id=p_variant_id;
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'product_variant_updated:'||p_variant_id::text);
  END IF;
  -- Refresh parent updated_at, including catalogue ordering, without changing price or stock in variant mode.
  IF NOT p_convert THEN UPDATE public.products SET updated_at=clock_timestamp() WHERE id=p_product_id; END IF;
  RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION novamart_admin.product_inventory_snapshot(uuid),novamart_admin.product_held_units(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_get_product_inventory(uuid),public.admin_save_product_pricing(uuid,text,integer,integer,integer,integer),public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_product_inventory(uuid),public.admin_save_product_pricing(uuid,text,integer,integer,integer,integer),public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean) TO authenticated;
COMMIT;
