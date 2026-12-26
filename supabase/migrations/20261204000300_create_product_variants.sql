BEGIN;
ALTER TABLE public.products ADD COLUMN has_variants boolean NOT NULL DEFAULT false;
CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE CHECK (length(btrim(sku)) BETWEEN 1 AND 120),
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'object' AND options <> '{}'::jsonb AND NOT jsonb_path_exists(options, '$.* ? (@.type() != "string" || @ == "")')),
  colour_hex text CHECK (colour_hex ~ '^#[0-9A-Fa-f]{6}$'),
  size_system text CHECK (size_system IN ('EU','UK','US','INT','BAG')),
  price integer NOT NULL CHECK (price > 0),
  compare_at_price integer CHECK (compare_at_price > price),
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, options)
);
CREATE INDEX product_variants_product_active_idx ON public.product_variants(product_id, sort_order) WHERE is_active;
CREATE TRIGGER product_variants_set_updated_at BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION private.set_catalogue_updated_at();
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_variants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.product_variants TO anon, authenticated;
CREATE POLICY "Anyone can read published product variants" ON public.product_variants FOR SELECT TO anon, authenticated USING (
  is_active AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_variants.product_id AND p.status = 'active' AND p.has_variants)
);
COMMENT ON COLUMN public.products.has_variants IS 'True when purchases must specify an active variant. Catalogue availability then derives from variant stock, not parent stock.';
COMMENT ON COLUMN public.product_variants.options IS 'Customer-facing option values, e.g. {"colour":"Black","size":"42"}. Variant is the inventory and pricing unit.';
COMMIT;
