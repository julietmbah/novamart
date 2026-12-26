-- Phase 7.4.6.1: make readiness follow the actual stock mode.
-- Original demo seeds copied parent stock into variants without clearing the old
-- parent count. Checkout ignores it when has_variants=true. Do not mutate stock.
-- Keep the original transition RPC, role checks, locks, hold guards and audit.
BEGIN;

CREATE OR REPLACE FUNCTION novamart_admin.product_publication_snapshot(p_id uuid, p_now timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  p public.products%ROWTYPE;
  v_details boolean;
  v_category boolean;
  v_image boolean;
  v_pricing boolean;
  v_pricing_issues text[]:=ARRAY[]::text[];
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
  IF p.currency<>'NGN' OR p.price<=0 THEN
    v_pricing_issues:=array_append(v_pricing_issues,'invalid_product_price');
  END IF;
  IF p.has_variants THEN
    -- Parent stock is not a sellable inventory pool in variant mode. A legacy
    -- residual count must not block publication or be added to availability.
    IF v_active=0 THEN
      v_pricing_issues:=array_append(v_pricing_issues,'no_enabled_variants');
    END IF;
    IF EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id AND v.is_active
      AND (v.price<=0 OR EXISTS(SELECT 1 FROM jsonb_each_text(v.options) e WHERE btrim(e.value)='')))
    THEN
      v_pricing_issues:=array_append(v_pricing_issues,'invalid_variant_values');
    END IF;
    IF EXISTS(SELECT 1 FROM public.product_variants a JOIN public.product_variants b
      ON b.product_id=a.product_id AND a.id<b.id
      WHERE a.product_id=p.id AND a.is_active AND b.is_active AND (
        NOT (a.options ?& ARRAY(SELECT jsonb_object_keys(b.options))) OR
        NOT (b.options ?& ARRAY(SELECT jsonb_object_keys(a.options))) OR
        (a.options ? 'size' AND a.size_system IS DISTINCT FROM b.size_system)))
    THEN
      v_pricing_issues:=array_append(v_pricing_issues,'incompatible_variant_attributes');
    END IF;
    IF EXISTS(SELECT 1 FROM public.product_variants a JOIN public.product_variants b
      ON b.product_id=a.product_id AND a.id<b.id
      WHERE a.product_id=p.id AND a.is_active AND b.is_active AND
        (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(a.options) e)
        = (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(b.options) e))
    THEN
      v_pricing_issues:=array_append(v_pricing_issues,'duplicate_variant_options');
    END IF;
  ELSIF EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=p.id) THEN
    v_pricing_issues:=array_append(v_pricing_issues,'unexpected_variants');
  END IF;
  v_pricing:=cardinality(v_pricing_issues)=0;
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
    novamart_admin.product_image_rows(p.id),v_details,v_category,v_image,v_pricing,v_pricing_issues)::text);
  RETURN jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'slug',p.slug,'status',p.status,'version',v_version,
    'checks',jsonb_build_object('details',v_details,'category',v_category,'image',v_image,'pricing',v_pricing),
    'pricingIssues',to_jsonb(v_pricing_issues),
    'available',v_available,'held',v_held,'hasVariants',p.has_variants,'activeVariants',v_active);
END;
$fn$;

REVOKE ALL ON FUNCTION novamart_admin.product_publication_snapshot(uuid,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON FUNCTION novamart_admin.product_publication_snapshot(uuid,timestamptz) IS
  'Publication checklist with specific pricing issues; variant-mode availability ignores residual parent stock. Internal only.';
COMMIT;
