-- Read-only: newest managed test orders and their reservation/physical stock information.
-- No customer contact information or secrets are selected.
SELECT o.order_reference, p.provider_reference, p.status AS payment_status,
       o.status AS order_status, o.payment_status AS order_payment_status,
       o.inventory_finalized_at, i.product_name, i.variant_id, i.quantity,
       CASE WHEN r.status='held' AND r.expires_at<=now() THEN 'expired' ELSE r.status END AS reservation_status,
       r.expires_at, CASE WHEN i.variant_id IS NULL THEN pr.stock_quantity ELSE v.stock_quantity END AS physical_stock,
       av.available AS available_stock
FROM public.orders o
JOIN public.order_items i ON i.order_id=o.id
JOIN public.products pr ON pr.id=i.product_id
LEFT JOIN public.product_variants v ON v.id=i.variant_id
LEFT JOIN public.payments p ON p.order_id=o.id
LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id
LEFT JOIN LATERAL (SELECT x.available FROM public.checkout_available_stock(ARRAY[i.product_id]) x WHERE x.variant_id IS NOT DISTINCT FROM i.variant_id) av ON true
WHERE o.inventory_managed
ORDER BY o.created_at DESC,i.id
LIMIT 50;
