-- NovaMart Phase 5.1: additive checkout schema. Apply once after Phase 4.
-- All money is NGN kobo. No shipping rates, orders or payments are seeded.
BEGIN;

CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home' CHECK (length(btrim(label)) BETWEEN 1 AND 50),
  recipient_name text NOT NULL CHECK (length(btrim(recipient_name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (length(btrim(phone)) BETWEEN 1 AND 32),
  address_line1 text NOT NULL CHECK (length(btrim(address_line1)) BETWEEN 1 AND 250),
  address_line2 text CHECK (length(address_line2) <= 250),
  city text NOT NULL CHECK (length(btrim(city)) BETWEEN 1 AND 100),
  state text NOT NULL CHECK (length(btrim(state)) BETWEEN 1 AND 100),
  postal_code text CHECK (length(postal_code) <= 20),
  country_code text NOT NULL DEFAULT 'NG' CHECK (country_code = 'NG'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_addresses_user_idx ON public.customer_addresses(user_id);
CREATE UNIQUE INDEX checkout_addresses_one_default_idx ON public.customer_addresses(user_id) WHERE is_default;

CREATE TABLE public.shipping_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  description text,
  fee_kobo integer NOT NULL CHECK (fee_kobo >= 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  -- NULL means nationwide; otherwise the checkout service must match the state.
  destination_state text CHECK (length(btrim(destination_state)) BETWEEN 1 AND 100),
  min_delivery_days integer NOT NULL CHECK (min_delivery_days >= 0),
  max_delivery_days integer NOT NULL CHECK (max_delivery_days >= min_delivery_days),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_reference text NOT NULL UNIQUE DEFAULT ('NM-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Server-generated request key to prevent duplicate checkout submissions.
  checkout_key uuid NOT NULL UNIQUE,
  -- Optional SHA-256 hash of a high-entropy guest access token, never the raw token.
  guest_access_token_hash text UNIQUE CHECK (guest_access_token_hash ~ '^[0-9a-f]{64}$'),
  contact_email text NOT NULL CHECK (length(btrim(contact_email)) BETWEEN 3 AND 254),
  recipient_name text NOT NULL CHECK (length(btrim(recipient_name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (length(btrim(phone)) BETWEEN 1 AND 32),
  address_line1 text NOT NULL CHECK (length(btrim(address_line1)) BETWEEN 1 AND 250),
  address_line2 text CHECK (length(address_line2) <= 250),
  city text NOT NULL CHECK (length(btrim(city)) BETWEEN 1 AND 100),
  state text NOT NULL CHECK (length(btrim(state)) BETWEEN 1 AND 100),
  postal_code text CHECK (length(postal_code) <= 20),
  country_code text NOT NULL DEFAULT 'NG' CHECK (country_code = 'NG'),
  shipping_method_id uuid REFERENCES public.shipping_methods(id) ON DELETE SET NULL,
  shipping_method_name text NOT NULL CHECK (length(btrim(shipping_method_name)) BETWEEN 1 AND 100),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  subtotal_kobo bigint NOT NULL CHECK (subtotal_kobo > 0),
  shipping_kobo bigint NOT NULL CHECK (shipping_kobo >= 0),
  total_kobo bigint GENERATED ALWAYS AS (subtotal_kobo + shipping_kobo) STORED,
  status text NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','confirmed','processing','shipped','delivered','cancelled','expired')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid','refunded','partially_refunded','review_required')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_orders_user_created_idx ON public.orders(user_id, created_at DESC);
CREATE INDEX checkout_orders_status_created_idx ON public.orders(status, created_at);

-- Ensure variant IDs belong to the specified product. Existing rows are preserved.
CREATE UNIQUE INDEX checkout_variant_product_id_uidx ON public.product_variants(product_id, id);
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id uuid,
  FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT,
  product_name text NOT NULL CHECK (length(btrim(product_name)) BETWEEN 1 AND 200),
  sku text NOT NULL CHECK (length(btrim(sku)) > 0),
  variant_options jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(variant_options) = 'object'),
  image_url text,
  unit_price_kobo integer NOT NULL CHECK (unit_price_kobo > 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  line_total_kobo bigint GENERATED ALWAYS AS (unit_price_kobo::bigint * quantity) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX checkout_order_items_base_uidx ON public.order_items(order_id, product_id) WHERE variant_id IS NULL;
CREATE UNIQUE INDEX checkout_order_items_variant_uidx ON public.order_items(order_id, variant_id) WHERE variant_id IS NOT NULL;
CREATE INDEX checkout_order_items_product_idx ON public.order_items(product_id, variant_id);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'paystack' CHECK (provider = 'paystack'),
  provider_reference text NOT NULL UNIQUE CHECK (length(btrim(provider_reference)) BETWEEN 1 AND 150),
  provider_transaction_id text UNIQUE,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  environment text NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','initialized','success','failed','abandoned','review_required','refunded','partially_refunded')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_payments_order_idx ON public.payments(order_id, created_at DESC);

CREATE TABLE public.inventory_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held','consumed','released','expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX checkout_reservations_expiry_idx ON public.inventory_reservations(expires_at) WHERE status = 'held';

CREATE TABLE public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'paystack' CHECK (provider = 'paystack'),
  event_key text NOT NULL CHECK (length(btrim(event_key)) BETWEEN 1 AND 200),
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 100),
  provider_reference text,
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','failed','ignored')),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_key)
);

-- Reuse the existing Phase 4 timestamp trigger function.
DO $setup$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_addresses','shipping_methods','orders','payments','inventory_reservations'] LOOP
    EXECUTE format('CREATE TRIGGER checkout_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.set_catalogue_updated_at()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['customer_addresses','shipping_methods','orders','order_items','payments','inventory_reservations','payment_webhook_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
  END LOOP;
END;
$setup$;

-- Read-only customer access. All mutations go through future verified server endpoints.
GRANT SELECT ON public.customer_addresses, public.orders, public.order_items TO authenticated;
CREATE POLICY checkout_addresses_read_own ON public.customer_addresses FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY checkout_orders_read_own ON public.orders FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY checkout_order_items_read_own ON public.order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = (SELECT auth.uid())));
GRANT SELECT ON public.shipping_methods TO anon, authenticated;
CREATE POLICY checkout_shipping_read_active ON public.shipping_methods FOR SELECT TO anon, authenticated USING (is_active);

COMMENT ON TABLE public.orders IS 'Order contact, delivery and amount snapshots. Guest lookup requires a verified server endpoint; never expose guest orders publicly.';
COMMENT ON TABLE public.order_items IS 'Purchased product and variant snapshots. Future atomic checkout must validate active status, price, stock and order subtotal.';
COMMENT ON TABLE public.inventory_reservations IS 'Reservation records only; future transactional stock allocation/release must enforce inventory availability.';
COMMENT ON TABLE public.payments IS 'Paystack payment attempts; status changes must be based on server-side provider verification.';
COMMENT ON TABLE public.payment_webhook_events IS 'Deduplication and processing records for signature-verified webhook events; no raw payment payload retained.';
COMMIT;
