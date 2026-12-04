BEGIN;
-- Safe to rerun: preserve existing customer data.
SELECT pg_advisory_xact_lock(hashtext('novamart_customer_shopping_migration')::bigint);
-- Private, account-owned shopping state. Prices are never persisted here.
CREATE TABLE IF NOT EXISTS public.customer_shopping (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 50),
  wishlist jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(wishlist) = 'array' AND jsonb_array_length(wishlist) <= 100),
  revision bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.customer_cart_merges (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  merge_id uuid NOT NULL,
  adjusted boolean NOT NULL DEFAULT false,
  PRIMARY KEY(merge_id)
);
-- Refuse incompatible pre-existing tables instead of silently accepting them.
DO $verify$
DECLARE
  t record;
  actual jsonb;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('customer_shopping', '{"user_id":"uuid","items":"jsonb","wishlist":"jsonb","revision":"bigint","updated_at":"timestamp with time zone"}'::jsonb, 'user_id'),
    ('customer_cart_merges', '{"user_id":"uuid","merge_id":"uuid","adjusted":"boolean"}'::jsonb, 'merge_id')
  ) AS x(table_name, columns_expected, pk_column)
  LOOP
    SELECT jsonb_object_agg(a.attname, pg_catalog.format_type(a.atttypid,a.atttypmod))
      INTO actual FROM pg_catalog.pg_attribute a
      WHERE a.attrelid = to_regclass('public.' || t.table_name) AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull;
    IF actual IS DISTINCT FROM t.columns_expected OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=to_regclass('public.' || t.table_name) AND a.attnum>0 AND NOT a.attisdropped AND NOT a.attnotnull
    ) THEN RAISE EXCEPTION 'Existing % has an incompatible column layout; no changes applied.', t.table_name; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attname=t.pk_column WHERE c.conrelid=to_regclass('public.' || t.table_name) AND c.contype='p' AND c.conkey=ARRAY[a.attnum]) THEN
      RAISE EXCEPTION 'Existing % has an incompatible primary key; no changes applied.',t.table_name;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attname='user_id' JOIN pg_catalog.pg_attribute b ON b.attrelid=c.confrelid AND b.attname='id' WHERE c.conrelid=to_regclass('public.' || t.table_name) AND c.contype='f' AND c.confrelid='auth.users'::regclass AND c.conkey=ARRAY[a.attnum] AND c.confkey=ARRAY[b.attnum] AND c.confdeltype='c' AND c.convalidated) THEN
      RAISE EXCEPTION 'Existing % is missing its expected customer foreign key; no changes applied.',t.table_name;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='public' AND tablename IN ('customer_shopping','customer_cart_merges') AND NOT (tablename='customer_shopping' AND policyname='customer_shopping_read_own')) THEN
    RAISE EXCEPTION 'Unexpected shopping RLS policy exists; review before applying this migration.';
  END IF;
END;
$verify$;
-- Restore the expected defaults without touching stored records.
ALTER TABLE public.customer_shopping ALTER COLUMN items SET DEFAULT '[]'::jsonb, ALTER COLUMN wishlist SET DEFAULT '[]'::jsonb, ALTER COLUMN revision SET DEFAULT 0, ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.customer_cart_merges ALTER COLUMN adjusted SET DEFAULT false;
-- Reapply the original limits, even if a prior table was missing them.
ALTER TABLE public.customer_shopping DROP CONSTRAINT IF EXISTS customer_shopping_items_check, DROP CONSTRAINT IF EXISTS customer_shopping_wishlist_check;
ALTER TABLE public.customer_shopping ADD CONSTRAINT customer_shopping_items_check CHECK (jsonb_typeof(items)='array' AND jsonb_array_length(items)<=50), ADD CONSTRAINT customer_shopping_wishlist_check CHECK (jsonb_typeof(wishlist)='array' AND jsonb_array_length(wishlist)<=100);
ALTER TABLE public.customer_shopping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_cart_merges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_shopping, public.customer_cart_merges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.customer_shopping TO authenticated;
DROP POLICY IF EXISTS customer_shopping_read_own ON public.customer_shopping;
CREATE POLICY customer_shopping_read_own ON public.customer_shopping FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- The row lock serializes mutations from multiple devices; direct writes are forbidden.
CREATE OR REPLACE FUNCTION public.mutate_customer_shopping(p_user uuid, p_action jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
  s public.customer_shopping%ROWTYPE;
  op text := p_action->>'kind';
  incoming jsonb;
  line jsonb;
  pid uuid;
  vid uuid;
  qty integer;
  old_qty integer;
  desired integer;
  available_stock integer;
  idx integer;
  merge_token uuid;
  was_adjusted boolean := false;
  saved boolean;
BEGIN
  IF uid IS NULL OR uid IS DISTINCT FROM p_user OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id=uid AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_action) IS DISTINCT FROM 'object' OR octet_length(p_action::text)>20000 OR op IS NULL OR op NOT IN ('add','quantity','remove','merge','wishlist') THEN
    RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.customer_shopping(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
  SELECT * INTO s FROM public.customer_shopping WHERE user_id=uid FOR UPDATE;
  IF op='wishlist' THEN
    pid := (p_action->>'productId')::uuid;
    IF pid IS NULL OR jsonb_typeof(p_action->'saved') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid wishlist action' USING ERRCODE='22023'; END IF;
    saved := (p_action->>'saved')::boolean;
    IF saved AND NOT s.wishlist @> jsonb_build_array(pid) THEN
      IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=pid AND status='active') THEN RAISE EXCEPTION 'Product unavailable' USING ERRCODE='P0001'; END IF;
      IF jsonb_array_length(s.wishlist)>=100 THEN RAISE EXCEPTION 'Wishlist limit reached (100 items)' USING ERRCODE='P0001'; END IF;
      s.wishlist := s.wishlist || jsonb_build_array(pid);
    ELSIF NOT saved THEN
      s.wishlist := s.wishlist - pid::text;
    END IF;
  ELSE
    IF op='merge' THEN
      merge_token := (p_action->>'mergeId')::uuid;
      incoming := p_action->'items';
      IF merge_token IS NULL OR jsonb_typeof(incoming) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid merge' USING ERRCODE='22023'; END IF;
      IF jsonb_array_length(incoming)>50 THEN RAISE EXCEPTION 'Invalid merge size' USING ERRCODE='22023'; END IF;
      INSERT INTO public.customer_cart_merges(user_id,merge_id) VALUES(uid,merge_token) ON CONFLICT(merge_id) DO NOTHING;
      IF NOT FOUND THEN
        SELECT m.adjusted INTO was_adjusted FROM public.customer_cart_merges m WHERE m.user_id=uid AND m.merge_id=merge_token;
        IF NOT FOUND THEN RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',true,'alreadyMerged',true); END IF;
        RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',was_adjusted);
      END IF;
      was_adjusted := false;
      IF (SELECT count(*) FROM jsonb_array_elements(incoming) e) <> (SELECT count(DISTINCT ((e->>'productId')::uuid,(e->>'variantId')::uuid)) FROM jsonb_array_elements(incoming) e) THEN RAISE EXCEPTION 'Duplicate merge items' USING ERRCODE='22023'; END IF;
    ELSE
      incoming := jsonb_build_array(p_action->'item');
    END IF;
    FOR line IN SELECT value FROM jsonb_array_elements(incoming) LOOP
      IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR NOT (line ? 'variantId') OR jsonb_typeof(line->'quantity') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid cart item' USING ERRCODE='22023'; END IF;
      pid := (line->>'productId')::uuid;
      vid := (line->>'variantId')::uuid;
      qty := (line->>'quantity')::integer;
      IF pid IS NULL OR qty IS NULL OR qty NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023'; END IF;
      idx := NULL; old_qty := 0;
      SELECT (e.ordinality-1)::integer,(e.value->>'quantity')::integer INTO idx,old_qty
      FROM jsonb_array_elements(s.items) WITH ORDINALITY e WHERE (e.value->>'productId')::uuid=pid AND (e.value->>'variantId')::uuid IS NOT DISTINCT FROM vid;
      old_qty := coalesce(old_qty,0);
      IF op IN ('quantity','remove') THEN
        IF idx IS NULL OR old_qty IS DISTINCT FROM qty THEN RAISE EXCEPTION 'Your cart changed. Refresh and try again.' USING ERRCODE='P0001'; END IF;
      END IF;
      IF op='remove' THEN s.items := s.items - idx; CONTINUE; END IF;
      IF op='quantity' THEN
        desired := (p_action->>'quantity')::integer;
        IF desired IS NULL OR desired NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023'; END IF;
      ELSE desired := old_qty+qty; END IF;
      IF desired>old_qty THEN
        SELECT CASE WHEN p.has_variants THEN v.stock_quantity ELSE p.stock_quantity END INTO available_stock
        FROM public.products p LEFT JOIN public.product_variants v ON v.id=vid AND v.product_id=p.id AND v.is_active
        WHERE p.id=pid AND p.status='active' AND ((p.has_variants AND v.id IS NOT NULL) OR (NOT p.has_variants AND vid IS NULL));
        available_stock := coalesce(available_stock,0);
        IF op='merge' THEN
          IF idx IS NULL AND jsonb_array_length(s.items)>=50 THEN was_adjusted := true; CONTINUE; END IF;
          IF desired>least(99,available_stock) THEN was_adjusted := true; END IF;
          desired := greatest(old_qty,least(desired,99,available_stock));
          IF desired=old_qty THEN CONTINUE; END IF;
        ELSE
          IF desired>99 THEN RAISE EXCEPTION 'The maximum quantity per item is 99.' USING ERRCODE='P0001'; END IF;
          IF desired>available_stock THEN RAISE EXCEPTION 'Not enough stock for this selection.' USING ERRCODE='P0001'; END IF;
          IF idx IS NULL AND jsonb_array_length(s.items)>=50 THEN RAISE EXCEPTION 'Your cart is full. Remove an item first.' USING ERRCODE='P0001'; END IF;
        END IF;
      END IF;
      line := jsonb_build_object('productId',pid,'variantId',vid,'quantity',desired);
      IF idx IS NULL THEN s.items := s.items || jsonb_build_array(line); ELSE s.items := jsonb_set(s.items,ARRAY[idx::text],line); END IF;
    END LOOP;
    IF op='merge' THEN UPDATE public.customer_cart_merges SET adjusted=was_adjusted WHERE merge_id=merge_token; END IF;
  END IF;
  UPDATE public.customer_shopping SET items=s.items,wishlist=s.wishlist,revision=revision+1,updated_at=now() WHERE user_id=uid RETURNING revision INTO s.revision;
  RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',was_adjusted);
END;
$$;
REVOKE ALL ON FUNCTION public.mutate_customer_shopping(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_customer_shopping(uuid,jsonb) TO authenticated;
COMMIT;
