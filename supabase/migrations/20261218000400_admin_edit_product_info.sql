-- Phase 7.4.3: edit existing product metadata, not price, stock, images,
-- variants or publication status. No changes to existing grants or RLS.
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_get_product_for_edit(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read')
     OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id',p.id,'status',p.status,
    'version',md5(jsonb_build_array(p.id,p.status,p.name,p.sku,p.slug,p.category_id,
      p.subcategory_id,p.brand,p.short_description,p.description)::text),
    'name',p.name,'sku',p.sku,'slug',p.slug,'category',p.category_id,
    'subcategory',p.subcategory_id,'brand',p.brand,'shortDescription',p.short_description,
    'description',p.description
  ) INTO v_result
  FROM public.products p WHERE p.id=p_product_id;
  RETURN v_result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_update_product_info(
  p_product_id uuid,
  p_expected_version text,
  p_name text,
  p_sku text,
  p_slug text,
  p_category uuid,
  p_subcategory uuid,
  p_brand text,
  p_short_description text,
  p_description text
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_current public.products%ROWTYPE;
  v_result jsonb;
  v_version text;
  v_name text := btrim(p_name);
  v_sku text := upper(btrim(p_sku));
  v_slug text := lower(btrim(p_slug));
  v_brand text := nullif(btrim(p_brand),'');
  v_short_description text := nullif(btrim(p_short_description),'');
  v_description text := btrim(p_description);
  v_constraint text;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read')
     OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL OR p_expected_version IS NULL OR p_expected_version !~ '^[0-9a-f]{32}$'
     OR v_name IS NULL OR char_length(v_name) NOT BETWEEN 2 AND 200 OR v_name !~ '[^[:space:]]'
     OR v_sku IS NULL OR char_length(v_sku) NOT BETWEEN 1 AND 120 OR v_sku !~ '^[A-Z0-9][A-Z0-9._-]*$'
     OR v_slug IS NULL OR char_length(v_slug) NOT BETWEEN 1 AND 180 OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR char_length(v_brand)>100 OR char_length(v_short_description)>300
     OR v_description IS NULL OR char_length(v_description) NOT BETWEEN 1 AND 5000 OR v_description !~ '[^[:space:]]'
     OR p_category IS NULL
  THEN RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_INPUT' USING ERRCODE = '22023'; END IF;

  -- Match a snapshot of only editable fields and current status. This is a
  -- concurrency token, not an authorization secret. Stock changes do not cause a
  -- conflict and cannot be overwritten because stock is never updated here.
  SELECT p.* INTO v_current FROM public.products p WHERE p.id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  v_version:=md5(jsonb_build_array(v_current.id,v_current.status,v_current.name,v_current.sku,
    v_current.slug,v_current.category_id,v_current.subcategory_id,v_current.brand,
    v_current.short_description,v_current.description)::text);
  IF v_version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_EDIT_CONFLICT' USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1 FROM public.categories c WHERE c.id=p_category AND c.is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_CATEGORY' USING ERRCODE = '22023'; END IF;
  IF p_subcategory IS NOT NULL THEN
    PERFORM 1 FROM public.subcategories s
    WHERE s.id=p_subcategory AND s.category_id=p_category AND s.is_active FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_SUBCATEGORY' USING ERRCODE = '22023'; END IF;
  END IF;

  -- Same normalized-SKU lock convention as draft creation, including conflicts
  -- with variant SKUs. Existing unique constraints cover concurrent slug writes.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('novamart-product-sku:'||v_sku,0));
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id<>p_product_id AND upper(btrim(p.sku))=v_sku)
     OR EXISTS (SELECT 1 FROM public.product_variants v WHERE upper(btrim(v.sku))=v_sku) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id<>p_product_id AND p.slug=v_slug) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
  END IF;

  -- Do not record an audit event or touch timestamps for a no-change submission.
  IF ROW(v_current.name,v_current.sku,v_current.slug,v_current.category_id,v_current.subcategory_id,
         v_current.brand,v_current.short_description,v_current.description)
     IS DISTINCT FROM ROW(v_name,v_sku,v_slug,p_category,p_subcategory,v_brand,v_short_description,v_description) THEN
    BEGIN
      UPDATE public.products p SET name=v_name,sku=v_sku,slug=v_slug,
        category_id=p_category,subcategory_id=p_subcategory,brand=v_brand,
        short_description=v_short_description,description=v_description
      WHERE p.id=p_product_id;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint='products_sku_key' THEN
        RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE = '23505';
      ELSIF v_constraint='products_slug_key' THEN
        RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
      END IF;
      RAISE;
    END;
    INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES (auth.uid(),'product_info_updated:'||p_product_id::text);
  END IF;

  v_result:=jsonb_build_object('id',p_product_id,'name',v_name,'sku',v_sku,'slug',v_slug,'status',v_current.status);
  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_get_product_for_edit(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_product_for_edit(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text) TO authenticated;

COMMENT ON FUNCTION public.admin_get_product_for_edit(uuid) IS 'Authorized product metadata and edit concurrency token.';
COMMENT ON FUNCTION public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text) IS
  'Updates whitelisted product metadata with role checks, row lock, stale-edit protection and atomic audit event; no price, inventory or status changes.';
COMMIT;
