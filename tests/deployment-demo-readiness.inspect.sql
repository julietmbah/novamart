-- Phase 9.4 — run ONLY in the new demo project's SQL Editor immediately after
-- bootstrap, before creating test users or orders. Read-only, no credentials/PII.
BEGIN READ ONLY;
WITH checks AS (
  SELECT 'Sample products' AS check_name, count(*) = 21 AS ok, count(*)::text AS detail
    FROM public.products
  UNION ALL SELECT 'Enabled variants', count(*) > 0, count(*)::text FROM public.product_variants WHERE is_active
  UNION ALL SELECT 'Enabled sample delivery options', count(*) = 3, count(*)::text FROM public.shipping_methods WHERE is_active
  UNION ALL SELECT 'No copied Auth accounts', count(*) = 0, count(*)::text FROM auth.users
  UNION ALL SELECT 'No copied profiles', count(*) = 0, count(*)::text FROM public.profiles
  UNION ALL SELECT 'No copied staff memberships', count(*) = 0, count(*)::text FROM novamart_admin.members
  UNION ALL SELECT 'No copied orders', count(*) = 0, count(*)::text FROM public.orders
  UNION ALL SELECT 'No copied payments', count(*) = 0, count(*)::text FROM public.payments
  UNION ALL SELECT 'No copied inventory reservations', count(*) = 0, count(*)::text FROM public.inventory_reservations
  UNION ALL SELECT 'No copied address records', count(*) = 0, count(*)::text FROM public.customer_addresses
  UNION ALL SELECT 'SKU registry includes every product and variant',
    NOT EXISTS (
      SELECT 1 FROM (
        SELECT id,upper(btrim(sku)) AS normalized_sku,'product' AS kind FROM public.products
        UNION ALL SELECT id,upper(btrim(sku)),'variant' FROM public.product_variants
      ) x LEFT JOIN novamart_admin.catalogue_skus s
        ON s.entity_id=x.id AND s.entity_kind=x.kind AND s.normalized_sku=x.normalized_sku
      WHERE s.entity_id IS NULL
    ), (SELECT count(*)::text FROM novamart_admin.catalogue_skus)
  UNION ALL SELECT 'Private image bucket and exact file limits',
    EXISTS (SELECT 1 FROM storage.buckets WHERE id='novamart-product-images' AND NOT public
       AND file_size_limit=3145728 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]
       AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp']::text[]),
    'Private; 3 MiB; JPEG/PNG/WebP'
  UNION ALL SELECT 'RLS on critical public tables', NOT EXISTS (
    SELECT 1 FROM unnest(ARRAY['profiles','products','product_variants','product_images','customer_shopping',
      'customer_addresses','orders','payments','inventory_reservations','checkout_test_receipt_emails']) t(name)
    WHERE NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||t.name) AND c.relrowsecurity)
  ), 'Required tables'
  UNION ALL SELECT 'No anonymous or customer direct payment/order writes',
    NOT has_table_privilege('anon','public.payments','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_any_column_privilege('anon','public.payments','SELECT,INSERT,UPDATE')
    AND NOT has_table_privilege('authenticated','public.payments','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_any_column_privilege('authenticated','public.payments','SELECT,INSERT,UPDATE')
    AND NOT has_table_privilege('anon','public.orders','INSERT,UPDATE,DELETE')
    AND NOT has_any_column_privilege('anon','public.orders','INSERT,UPDATE')
    AND NOT has_table_privilege('authenticated','public.orders','INSERT,UPDATE,DELETE')
    AND NOT has_any_column_privilege('authenticated','public.orders','INSERT,UPDATE'),
    'Restricted grants'
  UNION ALL SELECT 'Private administrator schema inaccessible',
    NOT has_schema_privilege('anon','novamart_admin','USAGE,CREATE')
    AND NOT has_schema_privilege('authenticated','novamart_admin','USAGE,CREATE'),
    'No anon/authenticated schema access'
  UNION ALL SELECT 'Privileged test-payment function execution',
    has_function_privilege('service_role','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE')
    AND NOT has_function_privilege('anon','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE')
    AND NOT has_function_privilege('authenticated','public.process_checkout_test_webhook(text,bigint,text,text)','EXECUTE'),
    'Service role only'
)
SELECT check_name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, detail
FROM checks ORDER BY check_name;
ROLLBACK;
