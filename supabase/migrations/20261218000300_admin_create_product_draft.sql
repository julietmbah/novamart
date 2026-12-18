-- Phase 7.4.2: administrator product draft creation.
-- Existing catalogue grants and storefront RLS are deliberately unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_product_form_options()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_categories jsonb;
  v_subcategories jsonb;
  v_brands jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read')
     OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name)
    ORDER BY c.sort_order,c.name,c.id),'[]'::jsonb)
  INTO v_categories
  FROM public.categories c WHERE c.is_active;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'categoryId',s.category_id,'name',s.name)
    ORDER BY s.sort_order,s.name,s.id),'[]'::jsonb)
  INTO v_subcategories
  FROM public.subcategories s JOIN public.categories c ON c.id=s.category_id
  WHERE s.is_active AND c.is_active;

  SELECT coalesce(jsonb_agg(b.name ORDER BY b.name),'[]'::jsonb)
  INTO v_brands
  FROM (
    SELECT DISTINCT btrim(p.brand) AS name
    FROM public.products p
    WHERE p.brand IS NOT NULL AND char_length(btrim(p.brand)) BETWEEN 1 AND 100
    ORDER BY name LIMIT 200
  ) b;

  RETURN jsonb_build_object('categories',v_categories,'subcategories',v_subcategories,'brands',v_brands);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_create_product_draft(
  p_name text,
  p_sku text,
  p_slug text,
  p_category uuid,
  p_subcategory uuid,
  p_brand text,
  p_short_description text,
  p_description text,
  p_price integer,
  p_compare_at_price integer,
  p_stock integer,
  p_low_stock_threshold integer
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_name text := btrim(p_name);
  v_sku text := upper(btrim(p_sku));
  v_slug text := lower(btrim(p_slug));
  v_brand text := nullif(btrim(p_brand),'');
  v_short_description text := nullif(btrim(p_short_description),'');
  v_description text := btrim(p_description);
  v_id uuid;
  v_constraint text;
BEGIN
  -- Authorization precedes every product lookup or write.
  IF NOT public.admin_has_permission('dashboard.read')
     OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 2 AND 200 OR v_name !~ '[^[:space:]]'
     OR v_sku IS NULL OR char_length(v_sku) NOT BETWEEN 1 AND 120
     OR v_sku !~ '^[A-Z0-9][A-Z0-9._-]*$'
     OR v_slug IS NULL OR char_length(v_slug) NOT BETWEEN 1 AND 180
     OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR char_length(v_brand)>100 OR char_length(v_short_description)>300
     OR v_description IS NULL OR char_length(v_description) NOT BETWEEN 1 AND 5000 OR v_description !~ '[^[:space:]]'
     OR p_price IS NULL OR p_price<=0
     OR (p_compare_at_price IS NOT NULL AND p_compare_at_price<=p_price)
     OR p_stock IS NULL OR p_stock<0
     OR p_low_stock_threshold IS NULL OR p_low_stock_threshold<0
     OR p_category IS NULL
  THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_INPUT' USING ERRCODE = '22023';
  END IF;

  -- Prevent concurrent category deactivation during creation.
  PERFORM 1 FROM public.categories c WHERE c.id=p_category AND c.is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_CATEGORY' USING ERRCODE = '22023';
  END IF;

  IF p_subcategory IS NOT NULL THEN
    PERFORM 1 FROM public.subcategories s
    WHERE s.id=p_subcategory AND s.category_id=p_category AND s.is_active FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ADMIN_PRODUCT_INVALID_SUBCATEGORY' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Serialize creation attempts for one normalized SKU. Future SKU mutations
  -- should follow the same lock convention. Existing unique constraints remain.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('novamart-product-sku:'||v_sku,0));
  IF EXISTS (SELECT 1 FROM public.products p WHERE upper(btrim(p.sku))=v_sku)
     OR EXISTS (SELECT 1 FROM public.product_variants v WHERE upper(btrim(v.sku))=v_sku) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.slug=v_slug) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
  END IF;

  BEGIN
    INSERT INTO public.products (
      name,sku,slug,category_id,subcategory_id,brand,short_description,description,
      price,compare_at_price,currency,stock_quantity,low_stock_threshold,status,
      has_variants,is_featured,is_new_arrival,specifications
    )
    VALUES (
      v_name,v_sku,v_slug,p_category,p_subcategory,v_brand,v_short_description,v_description,
      p_price,p_compare_at_price,'NGN',p_stock,p_low_stock_threshold,'draft',
      false,false,false,'{}'::jsonb
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint='products_sku_key' THEN
      RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE = '23505';
    ELSIF v_constraint='products_slug_key' THEN
      RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
    END IF;
    RAISE;
  END;

  -- The draft and audit event commit or roll back together.
  INSERT INTO novamart_admin.audit_log(actor_id,event)
  VALUES (auth.uid(),'product_draft_created:'||v_id::text);

  RETURN jsonb_build_object('id',v_id,'name',v_name,'sku',v_sku,'slug',v_slug,'status','draft');
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_product_form_options()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_product_form_options() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)
  TO authenticated;

COMMENT ON FUNCTION public.admin_product_form_options() IS 'Authorized product creation options; active categories and subcategories only.';
COMMENT ON FUNCTION public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer) IS
  'Creates one unpublished NGN base product and its audit event, with server-enforced permissions and validated fields. No publishing or direct table grants.';
COMMIT;
