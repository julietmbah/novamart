-- Phase 7.4.5.1 — automatic, immutable catalogue SKUs.
-- Backfill a private cross-table uniqueness registry without changing existing codes.
-- Run only after Phase 7.4.5, with the application stopped.
BEGIN;
LOCK TABLE public.products,public.product_variants IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE novamart_admin.catalogue_skus (
  normalized_sku text PRIMARY KEY CHECK (normalized_sku<>'' AND normalized_sku=upper(btrim(normalized_sku))),
  entity_kind text NOT NULL CHECK (entity_kind IN ('product','variant')),
  entity_id uuid NOT NULL,
  UNIQUE(entity_kind,entity_id)
);
ALTER TABLE novamart_admin.catalogue_skus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE novamart_admin.catalogue_skus FROM PUBLIC,anon,authenticated,service_role;
-- If legacy duplicates exist, the primary key aborts this migration. No SKU is rewritten.
INSERT INTO novamart_admin.catalogue_skus(normalized_sku,entity_kind,entity_id)
SELECT upper(btrim(sku)),'product',id FROM public.products
UNION ALL
SELECT upper(btrim(sku)),'variant',id FROM public.product_variants;

CREATE SEQUENCE novamart_admin.catalogue_sku_seq AS bigint START WITH 1 NO CYCLE;
REVOKE ALL ON SEQUENCE novamart_admin.catalogue_sku_seq FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION novamart_admin.next_catalogue_sku(p_kind text)
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path='' AS $fn$
DECLARE
  v_number text;
  v_code text;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('product','variant') THEN
    RAISE EXCEPTION 'ADMIN_SKU_INVALID_KIND' USING ERRCODE='22023';
  END IF;
  LOOP
    v_number:=nextval('novamart_admin.catalogue_sku_seq'::regclass)::text;
    v_code:=(CASE WHEN p_kind='product' THEN 'NM-' ELSE 'NM-V' END)
      ||lpad(v_number,greatest(6,char_length(v_number)),'0');
    -- Sequence numbers are atomic; skip existing or retired legacy codes.
    EXIT WHEN NOT EXISTS (SELECT 1 FROM novamart_admin.catalogue_skus WHERE normalized_sku=v_code);
  END LOOP;
  RETURN v_code;
END;
$fn$;

CREATE OR REPLACE FUNCTION novamart_admin.register_catalogue_sku()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  -- The unique index is the final authority even for simultaneous direct writes.
  -- An AFTER INSERT trigger avoids reserving codes for ON CONFLICT DO NOTHING rows.
  INSERT INTO novamart_admin.catalogue_skus(normalized_sku,entity_kind,entity_id)
  VALUES(upper(btrim(NEW.sku)),TG_ARGV[0],NEW.id)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SKU' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION novamart_admin.protect_catalogue_sku()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
  IF NEW.sku IS DISTINCT FROM OLD.sku OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'ADMIN_SKU_IMMUTABLE' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION novamart_admin.next_catalogue_sku(text),novamart_admin.register_catalogue_sku(),novamart_admin.protect_catalogue_sku() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER catalogue_sku_register AFTER INSERT ON public.products
FOR EACH ROW EXECUTE FUNCTION novamart_admin.register_catalogue_sku('product');
CREATE TRIGGER catalogue_sku_register AFTER INSERT ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION novamart_admin.register_catalogue_sku('variant');
CREATE TRIGGER catalogue_sku_protect BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION novamart_admin.protect_catalogue_sku();
CREATE TRIGGER catalogue_sku_protect BEFORE UPDATE ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION novamart_admin.protect_catalogue_sku();
-- Registry entries intentionally survive deletions so historical codes are not reused.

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
  v_sku text;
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

  IF p_sku IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_SKU_AUTOMATIC' USING ERRCODE='22023';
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

  IF EXISTS (SELECT 1 FROM public.products p WHERE p.slug=v_slug) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
  END IF;
  v_sku:=novamart_admin.next_catalogue_sku('product');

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
  v_sku text;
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

  v_sku:=v_current.sku;
  IF p_sku IS NOT NULL AND p_sku IS DISTINCT FROM v_sku THEN
    RAISE EXCEPTION 'ADMIN_SKU_IMMUTABLE' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id<>p_product_id AND p.slug=v_slug) THEN
    RAISE EXCEPTION 'ADMIN_PRODUCT_DUPLICATE_SLUG' USING ERRCODE = '23505';
  END IF;

  -- Do not record an audit event or touch timestamps for a no-change submission.
  IF ROW(v_current.name,v_current.sku,v_current.slug,v_current.category_id,v_current.subcategory_id,
         v_current.brand,v_current.short_description,v_current.description)
     IS DISTINCT FROM ROW(v_name,v_sku,v_slug,p_category,p_subcategory,v_brand,v_short_description,v_description) THEN
    BEGIN
      UPDATE public.products p SET name=v_name,slug=v_slug,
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
  IF p_variant_id IS NULL AND p_sku IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_SKU_AUTOMATIC' USING ERRCODE='22023';
  ELSIF p_variant_id IS NOT NULL AND p_sku IS NOT NULL AND p_sku IS DISTINCT FROM v_variant.sku THEN
    RAISE EXCEPTION 'ADMIN_SKU_IMMUTABLE' USING ERRCODE='22023';
  END IF;
  v_identity_changed:=p_variant_id IS NULL OR ROW(v_variant.options,v_variant.colour_hex,v_variant.size_system)
    IS DISTINCT FROM ROW(p_options,p_colour_hex,p_size_system);
  IF v_identity_changed THEN
    IF p_variant_id IS NOT NULL AND (v_product.status<>'draft' OR EXISTS (
      SELECT 1 FROM public.order_items WHERE variant_id=p_variant_id
    )) THEN RAISE EXCEPTION 'ADMIN_VARIANT_IDENTITY_LOCKED' USING ERRCODE='22023'; END IF;
    IF p_options IS NULL OR jsonb_typeof(p_options)<>'object' OR p_options='{}'::jsonb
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
    IF p_options->>'colour' ~ '^#[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$' THEN
      RAISE EXCEPTION 'ADMIN_VARIANT_COLOUR_NAME' USING ERRCODE='22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id=p_product_id AND v.id IS DISTINCT FROM p_variant_id
      AND (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(v.options) e)
        = (SELECT jsonb_object_agg(lower(e.key),lower(btrim(e.value))) FROM jsonb_each_text(p_options) e))
    THEN RAISE EXCEPTION 'ADMIN_VARIANT_DUPLICATE_OPTIONS' USING ERRCODE='23505'; END IF;
  END IF;
  v_sku:=v_variant.sku;
  -- Every selectable option must share the same dimensions as the other active variants:
  -- the storefront requires one choice for each dimension.
  IF p_active AND (v_identity_changed OR NOT coalesce(v_variant.is_active,false)) AND EXISTS (
    SELECT 1 FROM public.product_variants v WHERE v.product_id=p_product_id AND v.id IS DISTINCT FROM p_variant_id AND v.is_active
      AND (NOT (v.options ?& ARRAY(SELECT jsonb_object_keys(p_options))) OR
           NOT (p_options ?& ARRAY(SELECT jsonb_object_keys(v.options)))
           OR (p_options ? 'size' AND v.size_system IS DISTINCT FROM p_size_system))
  ) THEN RAISE EXCEPTION 'ADMIN_VARIANT_DIMENSIONS' USING ERRCODE='22023'; END IF;
  IF p_variant_id IS NULL THEN
    v_sku:=novamart_admin.next_catalogue_sku('variant');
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
    UPDATE public.product_variants SET options=p_options,colour_hex=p_colour_hex,size_system=p_size_system,
      price=p_price,compare_at_price=p_compare_at_price,stock_quantity=p_stock,is_active=p_active WHERE id=p_variant_id;
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'product_variant_updated:'||p_variant_id::text);
  END IF;
  -- Refresh parent updated_at, including catalogue ordering, without changing price or stock in variant mode.
  IF NOT p_convert THEN UPDATE public.products SET updated_at=clock_timestamp() WHERE id=p_product_id; END IF;
  RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer),
public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text),
public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)
FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer),
public.admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text),
public.admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)
TO authenticated;
COMMIT;
