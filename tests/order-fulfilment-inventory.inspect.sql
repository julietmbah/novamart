-- DEVELOPMENT DATABASE ONLY. Read-only report; no user details or credentials.
-- Counts flag items to investigate, never repair or restock automatically.
-- Run after stopping the app/ngrok for a quiet snapshot.
-- Single SELECT: one PostgreSQL statement snapshot; the SQL editor displays the result table.
WITH
  managed AS (SELECT * FROM public.orders WHERE inventory_managed),
  paid AS (SELECT * FROM managed WHERE payment_status='paid'),
  held AS (
    SELECT i.product_id,i.variant_id,sum(r.quantity) AS units
    FROM public.inventory_reservations r JOIN public.order_items i ON i.id=r.order_item_id
    WHERE r.status='held' AND r.expires_at>statement_timestamp()
    GROUP BY i.product_id,i.variant_id
  ),
  bad_hold AS (
    SELECT h.* FROM held h LEFT JOIN public.products p ON p.id=h.product_id
    LEFT JOIN public.product_variants v ON v.id=h.variant_id AND v.product_id=h.product_id
    WHERE h.units>coalesce(CASE WHEN h.variant_id IS NULL THEN p.stock_quantity ELSE v.stock_quantity END,0)
  ),
  checks AS (
    SELECT 1 AS position,'Paid managed orders without complete stock confirmation' AS check_name,
      count(*) AS records FROM paid o
      WHERE o.inventory_finalized_at IS NULL OR o.paid_at IS NULL
        OR NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id)
        OR EXISTS(SELECT 1 FROM public.order_items i LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id
          WHERE i.order_id=o.id AND (r.id IS NULL OR r.status<>'consumed' OR r.quantity<>i.quantity))
    UNION ALL
    SELECT 2,'Paid managed orders without one matching verified test payment',count(*) FROM paid o
      WHERE (SELECT count(*) FROM public.payments p WHERE p.order_id=o.id)<>1
        OR (SELECT count(*) FROM public.payments p WHERE p.order_id=o.id AND p.environment='test' AND p.status='success'
            AND p.amount_kobo=o.total_kobo AND p.currency=o.currency AND p.verified_at IS NOT NULL
            AND p.provider_transaction_id ~ '^[0-9]{1,20}$' AND p.provider_transaction_id !~ '^0+$')<>1
    UNION ALL
    SELECT 3,'Managed orders with consumed stock but no finalization date',count(*) FROM managed o
      WHERE o.inventory_finalized_at IS NULL AND EXISTS(SELECT 1 FROM public.order_items i JOIN public.inventory_reservations r ON r.order_item_id=i.id
        WHERE i.order_id=o.id AND r.status='consumed')
    UNION ALL
    SELECT 4,'Stock options with active holds exceeding physical stock',count(*) FROM bad_hold
    UNION ALL
    SELECT 5,'Cancelled managed orders with active holds or finalized stock',count(*) FROM managed o
      WHERE o.status='cancelled' AND (o.inventory_finalized_at IS NOT NULL OR EXISTS(
        SELECT 1 FROM public.order_items i JOIN public.inventory_reservations r ON r.order_item_id=i.id
        WHERE i.order_id=o.id AND r.status='held' AND r.expires_at>statement_timestamp()))
    UNION ALL
    SELECT 6,'Managed orders marked shipped or delivered without stock finalization',count(*) FROM managed
      WHERE status IN ('shipped','delivered') AND inventory_finalized_at IS NULL
    UNION ALL
    SELECT 7,'Managed orders with mismatched item totals',count(*) FROM managed o
      WHERE (SELECT coalesce(sum(i.line_total_kobo),0) FROM public.order_items i WHERE i.order_id=o.id)<>o.subtotal_kobo
    UNION ALL
    SELECT 8,'Negative product or variant stock', (SELECT count(*) FROM public.products WHERE stock_quantity<0)
      +(SELECT count(*) FROM public.product_variants WHERE stock_quantity<0)
  ),
  info AS (
    SELECT 9 AS position,'Orders awaiting payment review (do not fulfil automatically)' AS check_name,count(*) AS records FROM public.orders WHERE payment_status='review_required'
    UNION ALL
    SELECT 10,'Older paid orders predating managed inventory',count(*) FROM public.orders WHERE NOT inventory_managed AND payment_status='paid'
    UNION ALL
    SELECT 11,'Expired holds not yet labelled expired (already excluded from availability)',count(*) FROM public.inventory_reservations
      WHERE status='held' AND expires_at<=statement_timestamp()
    UNION ALL
    SELECT 12,'Managed paid orders included in this report',count(*) FROM paid
  )
SELECT check_name,records,CASE WHEN records=0 THEN 'OK' ELSE 'Needs review' END AS result,position FROM checks
UNION ALL
SELECT check_name,records,'Information only',position FROM info
ORDER BY position;
