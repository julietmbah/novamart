-- READ ONLY: recent NovaMart test attempts (review-required first).
-- No email, customer identifiers, checkout keys, hosted URLs or credentials.
-- A processed webhook may also represent a verified payment awaiting stock review.
-- A locally pending/initialized attempt is NOT a confirmed provider failure.
SELECT o.order_reference, p.provider_reference, o.status AS order_status,
       o.payment_status AS order_payment_status, p.status AS recorded_attempt_status,
       p.amount_kobo, p.currency, p.verified_at,
       o.inventory_finalized_at IS NOT NULL AS stock_finalized,
       (SELECT coalesce(sum(r.quantity),0) FROM public.inventory_reservations r
           JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=o.id AND r.status='held' AND r.expires_at>now()) AS units_held,
       (SELECT coalesce(sum(r.quantity),0) FROM public.inventory_reservations r
           JOIN public.order_items i ON i.id=r.order_item_id WHERE i.order_id=o.id AND r.status='consumed') AS units_consumed,
       (SELECT count(*) FROM public.payment_webhook_events e WHERE e.provider='paystack' AND e.provider_reference=p.provider_reference AND e.status='processed') AS processed_webhooks,
       (SELECT j.status FROM public.checkout_test_receipt_emails j WHERE j.order_id=o.id) AS email_job_status,
       CASE WHEN o.payment_status='review_required' THEN 'Needs review - do not fulfil or pay again'
            WHEN p.status='success' AND o.inventory_finalized_at IS NOT NULL AND o.payment_status='paid' THEN 'Confirmed payment and stock'
            WHEN p.status IN ('pending','initialized') THEN 'Check provider status - do not assume failure'
            ELSE 'Check recorded payment status' END AS review_note
FROM public.payments p JOIN public.orders o ON o.id=p.order_id
WHERE p.provider='paystack' AND p.environment='test' AND p.provider_reference ~ '^NMTEST-[a-f0-9]{32}$'
ORDER BY (o.payment_status='review_required') DESC,p.created_at DESC,p.id
LIMIT 50;
