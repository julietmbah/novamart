-- NovaMart Phase 5.10
-- Customer Order Management acceptance tests
-- Run in Supabase SQL Editor as postgres.

DO $test$
DECLARE
    x record;
    r jsonb;
    d jsonb;
    p1 jsonb;
    p2 jsonb;
    denied boolean := false;

BEGIN

    -- 1. Verify function access permissions.

    IF has_function_privilege(
        'anon',
        'public.list_customer_orders(text,text,integer,integer)',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.get_customer_order_detail(text)',
        'EXECUTE'
    )
    OR NOT has_function_privilege(
        'authenticated',
        'public.list_customer_orders(text,text,integer,integer)',
        'EXECUTE'
    )
    OR NOT has_function_privilege(
        'authenticated',
        'public.get_customer_order_detail(text)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION 'FAIL: Order history function access grants';
    END IF;

    -- 2. Load test context before switching roles.

    WITH sample AS (
        SELECT
            o.id,
            o.user_id,
            o.order_reference,
            o.total_kobo,
            private.customer_order_state(
                o.status,
                o.payment_status
            ) AS state,

            EXISTS (
                SELECT 1
                FROM public.payments p
                WHERE p.order_id = o.id
                AND private.checkout_test_receipt_payload(
                    o.id,
                    p.provider_reference
                ) IS NOT NULL
            )
            AND NOT EXISTS (
                SELECT 1
                FROM public.payments p
                WHERE p.order_id = o.id
                AND p.environment <> 'test'
            ) AS has_receipt

        FROM public.orders o

        JOIN auth.users u
            ON u.id = o.user_id
            AND u.email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id)

        ORDER BY
            (
                o.payment_status = 'paid'
                AND o.inventory_finalized_at IS NOT NULL
            ) DESC,
            o.created_at DESC,
            o.id DESC

        LIMIT 1
    )

    SELECT
        s.*,

        (
            SELECT u.id
            FROM auth.users u
            WHERE u.email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id)
            AND u.id <> s.user_id
            ORDER BY u.id
            LIMIT 1
        ) AS other_user,

        (
            SELECT count(*)
            FROM public.orders o
            WHERE o.user_id = s.user_id
        ) AS expected_total

    INTO x
    FROM sample s;

    IF NOT FOUND OR x.other_user IS NULL THEN
        RAISE EXCEPTION
            'Need two verified test accounts and at least one registered order.';
    END IF;

    -- 3. Switch to authenticated customer permissions.

    EXECUTE 'SET LOCAL ROLE authenticated';

    IF current_user <> 'authenticated' THEN
        RAISE EXCEPTION 'FAIL: Role switching';
    END IF;

    PERFORM set_config(
        'request.jwt.claim.sub',
        x.user_id::text,
        true
    );

    PERFORM set_config(
        'request.jwt.claims',
        jsonb_build_object(
            'sub', x.user_id,
            'role', 'authenticated'
        )::text,
        true
    );

    -- 4. Verify customer order history.

    r := public.list_customer_orders(
        '', 'all', 1, 8
    );

    IF (r->>'total')::bigint
        IS DISTINCT FROM x.expected_total
    THEN
        RAISE EXCEPTION 'FAIL: Owner order list total';
    END IF;

    -- 5. Verify order reference and status filtering.

    r := public.list_customer_orders(
        x.order_reference,
        x.state,
        1,
        8
    );

    IF (r->>'total')::bigint IS DISTINCT FROM 1
    OR r->'orders'->0->>'orderNumber'
        IS DISTINCT FROM x.order_reference
    THEN
        RAISE EXCEPTION 'FAIL: Order reference and status filter';
    END IF;

    -- 6. Verify order details and sensitive data protection.

    d := public.get_customer_order_detail(
        x.order_reference
    );

    IF d IS NULL
    OR (d->>'totalKobo')::bigint
        IS DISTINCT FROM x.total_kobo
    OR d ? 'checkoutKey'
    OR d ? 'userId'
    OR d ? 'contactEmail'
    OR jsonb_typeof(d->'items')
        IS DISTINCT FROM 'array'
    THEN
        RAISE EXCEPTION 'FAIL: Order details or sensitive fields';
    END IF;

    -- 7. Verify receipt availability.

    IF x.has_receipt
    AND (
        d->'receipt' IS NULL
        OR d->'receipt' = 'null'::jsonb
        OR d->'receipt'->>'orderNumber'
            IS DISTINCT FROM x.order_reference
    )
    THEN
        RAISE EXCEPTION 'FAIL: Verified receipt missing';
    END IF;

    IF NOT x.has_receipt
    AND d->'receipt' IS DISTINCT FROM 'null'::jsonb
    THEN
        RAISE EXCEPTION 'FAIL: Unverified receipt exposed';
    END IF;

    -- 8. Verify pagination.

    p1 := public.list_customer_orders('', 'all', 1, 1);
    p2 := public.list_customer_orders('', 'all', 2, 1);

    IF x.expected_total > 1
    AND p1->'orders'->0->>'orderNumber'
        = p2->'orders'->0->>'orderNumber'
    THEN
        RAISE EXCEPTION 'FAIL: Pagination duplicate';
    END IF;

    -- 9. Switch to the second customer account.

    PERFORM set_config(
        'request.jwt.claim.sub',
        x.other_user::text,
        true
    );

    PERFORM set_config(
        'request.jwt.claims',
        jsonb_build_object(
            'sub', x.other_user,
            'role', 'authenticated'
        )::text,
        true
    );

    -- Verify cross-account protection.

    IF public.get_customer_order_detail(
        x.order_reference
    ) IS NOT NULL
    THEN
        RAISE EXCEPTION
            'FAIL: Another customer''s order or receipt exposed';
    END IF;

    r := public.list_customer_orders(
        x.order_reference,
        'all',
        1,
        8
    );

    IF (r->>'total')::bigint IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'FAIL: Another customer''s order exposed in search';
    END IF;

    -- 10. Verify unauthenticated access protection.

    PERFORM set_config(
        'request.jwt.claim.sub',
        '',
        true
    );

    PERFORM set_config(
        'request.jwt.claims',
        '{}',
        true
    );

    BEGIN

        PERFORM public.list_customer_orders(
            '', 'all', 1, 8
        );

    EXCEPTION
        WHEN insufficient_privilege THEN
            denied := true;

    END;

    IF NOT denied THEN
        RAISE EXCEPTION 'FAIL: Missing identity was not denied';
    END IF;

    EXECUTE 'RESET ROLE';

    RAISE NOTICE
        'PASS: All customer order history acceptance checks passed.';

END;
$test$;