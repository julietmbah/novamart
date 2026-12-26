-- Phase 7.4.1: read-only, administrator-only catalogue listing.
-- Do not change storefront RLS or grant administrators direct table writes.
BEGIN;
CREATE OR REPLACE FUNCTION public.admin_list_products(
  p_query text DEFAULT '',
  p_status text DEFAULT 'all',
  p_category uuid DEFAULT NULL,
  p_stock text DEFAULT 'all',
  p_sort text DEFAULT 'updated',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 10
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_query text;
  v_result jsonb;
BEGIN
  -- Check both permissions at the database, independently of the application.
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_query IS NULL OR char_length(p_query)>100
    OR p_status IS NULL OR p_status NOT IN ('all','active','draft','archived')
    OR p_stock IS NULL OR p_stock NOT IN ('all','in_stock','low_stock','out_of_stock')
    OR p_sort IS NULL OR p_sort NOT IN ('updated','newest','name','price_asc','price_desc','stock_asc')
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000
    OR p_page_size IS NULL OR p_page_size NOT IN (10,20,50)
  THEN RAISE EXCEPTION 'INVALID_PRODUCT_LIST_FILTER' USING ERRCODE = '22023'; END IF;
  v_query := lower(btrim(p_query));

  WITH candidates AS MATERIALIZED (
    SELECT p.id,p.category_id,p.name,p.slug,p.sku,p.brand,p.price,p.stock_quantity,
      p.low_stock_threshold,p.has_variants,p.status,p.created_at,p.updated_at,
      c.name AS category_name,c.is_active AS category_active,
      s.name AS subcategory_name,s.is_active AS subcategory_active
    FROM public.products p
    JOIN public.categories c ON c.id=p.category_id
    LEFT JOIN public.subcategories s ON s.id=p.subcategory_id AND s.category_id=p.category_id
    WHERE p.currency='NGN'
      AND (p_status='all' OR p.status=p_status)
      AND (p_category IS NULL OR p.category_id=p_category)
      AND (v_query='' OR strpos(lower(p.name),v_query)>0 OR strpos(lower(p.sku),v_query)>0
        OR strpos(lower(coalesce(p.brand,'')),v_query)>0 OR strpos(lower(p.slug),v_query)>0
        OR EXISTS (SELECT 1 FROM public.product_variants v
          WHERE v.product_id=p.id AND strpos(lower(v.sku),v_query)>0))
  ), holds AS (
    SELECT i.product_id AS pid,i.variant_id AS vid,sum(r.quantity) AS qty
    FROM public.inventory_reservations r
    JOIN public.order_items i ON i.id=r.order_item_id
    JOIN candidates c ON c.id=i.product_id
    WHERE r.status='held' AND r.expires_at>v_now
    GROUP BY i.product_id,i.variant_id
  ), skus AS (
    SELECT c.id AS pid,NULL::uuid AS vid,c.price,c.stock_quantity AS stock,c.low_stock_threshold AS threshold
      FROM candidates c WHERE NOT c.has_variants
    UNION ALL
    SELECT c.id,v.id,v.price,v.stock_quantity,c.low_stock_threshold
      FROM candidates c JOIN public.product_variants v ON v.product_id=c.id
      WHERE c.has_variants AND v.is_active
  ), availability AS (
    SELECT s.pid,s.price,s.threshold,greatest(0,s.stock-coalesce(h.qty,0)) AS available
    FROM skus s LEFT JOIN holds h ON h.pid=s.pid AND h.vid IS NOT DISTINCT FROM s.vid
  ), sku_totals AS (
    SELECT a.pid,count(*) AS active_skus,min(a.price) AS min_price,max(a.price) AS max_price,
      sum(a.available) AS available_units,
      count(*) FILTER (WHERE a.available<=a.threshold) AS attention_skus
    FROM availability a GROUP BY a.pid
  ), variant_totals AS (
    SELECT v.product_id,count(*) AS total_variants
    FROM public.product_variants v JOIN candidates c ON c.id=v.product_id
    WHERE c.has_variants GROUP BY v.product_id
  ), catalogue AS (
    SELECT c.*,coalesce(s.active_skus,0) AS active_skus,s.min_price,s.max_price,
      coalesce(v.total_variants,0) AS total_variants,coalesce(s.available_units,0) AS available_units,
      CASE WHEN coalesce(s.available_units,0)=0 THEN 'out_of_stock'
        WHEN s.attention_skus>0 THEN 'low_stock' ELSE 'in_stock' END AS stock_state
    FROM candidates c LEFT JOIN sku_totals s ON s.pid=c.id LEFT JOIN variant_totals v ON v.product_id=c.id
  ), filtered AS MATERIALIZED (
    SELECT * FROM catalogue c WHERE p_stock='all' OR c.stock_state=p_stock
  ), totals AS (
    SELECT count(*) AS total FROM filtered
  ), pagination AS (
    SELECT total, greatest(1,(total+p_page_size-1)/p_page_size) AS pages,
      least(p_page,greatest(1,(total+p_page_size-1)/p_page_size)) AS current_page
    FROM totals
  ), ranked AS (
    SELECT f.*,row_number() OVER (ORDER BY
      CASE WHEN p_sort='updated' THEN f.updated_at END DESC NULLS LAST,
      CASE WHEN p_sort='newest' THEN f.created_at END DESC NULLS LAST,
      CASE WHEN p_sort='name' THEN lower(f.name) END ASC NULLS LAST,
      CASE WHEN p_sort='price_asc' THEN f.min_price END ASC NULLS LAST,
      CASE WHEN p_sort='price_desc' THEN f.min_price END DESC NULLS LAST,
      CASE WHEN p_sort='stock_asc' THEN f.available_units END ASC NULLS LAST,
      f.id ASC) AS row_rank
    FROM filtered f
  ), page_rows AS (
    SELECT r.* FROM ranked r CROSS JOIN pagination p
    WHERE r.row_rank>(p.current_page-1)*p_page_size AND r.row_rank<=p.current_page*p_page_size
  )
  SELECT jsonb_build_object(
    'currency','NGN',
    'counts',(SELECT jsonb_build_object(
      'total',count(*),'active',count(*) FILTER (WHERE p.status='active'),
      'draft',count(*) FILTER (WHERE p.status='draft'),'archived',count(*) FILTER (WHERE p.status='archived'))
      FROM public.products p WHERE p.currency='NGN'),
    'categories',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.is_active)
      ORDER BY c.sort_order,c.name,c.id),'[]'::jsonb) FROM public.categories c),
    'total',pg.total,'page',pg.current_page,'pages',pg.pages,'pageSize',p_page_size,
    'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'name',r.name,'slug',r.slug,'sku',r.sku,'brand',r.brand,
      'category',r.category_name,'subcategory',r.subcategory_name,'categoryId',r.category_id,
      'status',r.status,'hasVariants',r.has_variants,'activeSkus',r.active_skus,
      'totalVariants',r.total_variants,'available',r.available_units,'stockState',r.stock_state,
      'minPrice',r.min_price,'maxPrice',r.max_price,'image',img.image_url,
      'published',r.status='active' AND r.category_active AND coalesce(r.subcategory_active,true),
      'updatedAt',r.updated_at
    ) ORDER BY r.row_rank),'[]'::jsonb) FROM page_rows r
      LEFT JOIN LATERAL (
        SELECT i.image_url FROM public.product_images i WHERE i.product_id=r.id
        ORDER BY i.is_primary DESC,i.sort_order,i.id LIMIT 1
            ) img ON true)
  )
  INTO v_result FROM pagination pg;
  RETURN v_result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_list_products(text,text,uuid,text,text,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_products(text,text,uuid,text,text,integer,integer) TO authenticated;
COMMENT ON FUNCTION public.admin_list_products(text,text,uuid,text,text,integer,integer) IS
  'Phase 7.4.1: read-only administrator catalogue, bounded pagination and literal search with reservation-aware inventory. Existing storefront grants remain unchanged.';
COMMIT;
