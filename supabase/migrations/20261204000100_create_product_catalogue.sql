BEGIN;

-- ==========================================
-- NovaMart Product Catalogue
-- ==========================================

-- 1. Main categories

CREATE TABLE public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL
        CHECK (char_length(trim(name)) BETWEEN 2 AND 100),

    slug TEXT NOT NULL UNIQUE
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),

    description TEXT,
    image_url TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- 2. Subcategories

CREATE TABLE public.subcategories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID NOT NULL
        REFERENCES public.categories(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL
        CHECK (char_length(trim(name)) BETWEEN 2 AND 100),

    slug TEXT NOT NULL
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),

    description TEXT,
    image_url TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (category_id, slug),
    UNIQUE (category_id, id)
);


-- 3. Products

CREATE TABLE public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID NOT NULL
        REFERENCES public.categories(id)
        ON DELETE RESTRICT,

    subcategory_id UUID,

    name TEXT NOT NULL
        CHECK (char_length(trim(name)) BETWEEN 2 AND 200),

    slug TEXT NOT NULL UNIQUE
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),

    sku TEXT NOT NULL UNIQUE,

    brand TEXT,
    short_description TEXT,
    description TEXT NOT NULL,

    -- Monetary values are stored in kobo.
    price INTEGER NOT NULL
        CHECK (price > 0),

    compare_at_price INTEGER
        CHECK (compare_at_price > price),

    currency TEXT NOT NULL DEFAULT 'NGN'
        CHECK (currency = 'NGN'),

    stock_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (stock_quantity >= 0),

    low_stock_threshold INTEGER NOT NULL DEFAULT 5
        CHECK (low_stock_threshold >= 0),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'active', 'archived')),

    is_featured BOOLEAN NOT NULL DEFAULT false,
    is_new_arrival BOOLEAN NOT NULL DEFAULT false,

    specifications JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(specifications) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT products_subcategory_category_fk
        FOREIGN KEY (category_id, subcategory_id)
        REFERENCES public.subcategories(category_id, id)
        ON DELETE RESTRICT
);


-- 4. Product photographs

CREATE TABLE public.product_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id)
        ON DELETE CASCADE,

    image_url TEXT NOT NULL
        CHECK (char_length(trim(image_url)) > 0),

    alt_text TEXT NOT NULL
        CHECK (char_length(trim(alt_text)) > 0),

    is_primary BOOLEAN NOT NULL DEFAULT false,

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (product_id, sort_order)
);


-- ==========================================
-- 5. Database indexes
-- ==========================================

CREATE INDEX idx_subcategories_category
ON public.subcategories(category_id);

CREATE INDEX idx_products_category
ON public.products(category_id);

CREATE INDEX idx_products_subcategory
ON public.products(subcategory_id);

CREATE INDEX idx_products_active_price
ON public.products(price)
WHERE status = 'active';

CREATE INDEX idx_products_active_created
ON public.products(created_at DESC)
WHERE status = 'active';

CREATE INDEX idx_products_featured
ON public.products(created_at DESC)
WHERE status = 'active' AND is_featured = true;

CREATE UNIQUE INDEX idx_product_primary_image
ON public.product_images(product_id)
WHERE is_primary = true;


-- ==========================================
-- 6. Automatic timestamp management
-- ==========================================

CREATE FUNCTION private.set_catalogue_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_catalogue_updated_at()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER categories_set_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW
EXECUTE FUNCTION private.set_catalogue_updated_at();

CREATE TRIGGER subcategories_set_updated_at
BEFORE UPDATE ON public.subcategories
FOR EACH ROW
EXECUTE FUNCTION private.set_catalogue_updated_at();

CREATE TRIGGER products_set_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION private.set_catalogue_updated_at();


-- ==========================================
-- 7. Enable Row Level Security
-- ==========================================

ALTER TABLE public.categories
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subcategories
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.products
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.product_images
ENABLE ROW LEVEL SECURITY;


-- ==========================================
-- 8. Restrict database permissions
-- ==========================================

REVOKE ALL ON TABLE
    public.categories,
    public.subcategories,
    public.products,
    public.product_images
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
    public.categories,
    public.subcategories,
    public.products,
    public.product_images
TO anon, authenticated;


-- ==========================================
-- 9. Public catalogue access policies
-- ==========================================

CREATE POLICY "Anyone can read active categories"
ON public.categories
FOR SELECT
TO anon, authenticated
USING (is_active = true);


CREATE POLICY "Anyone can read active subcategories"
ON public.subcategories
FOR SELECT
TO anon, authenticated
USING (
    is_active = true
    AND EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = subcategories.category_id
          AND c.is_active = true
    )
);


CREATE POLICY "Anyone can read active products"
ON public.products
FOR SELECT
TO anon, authenticated
USING (
    status = 'active'

    AND EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = products.category_id
          AND c.is_active = true
    )

    AND (
        subcategory_id IS NULL
        OR EXISTS (
            SELECT 1
            FROM public.subcategories s
            WHERE s.id = products.subcategory_id
              AND s.category_id = products.category_id
              AND s.is_active = true
        )
    )
);


CREATE POLICY "Anyone can read published product images"
ON public.product_images
FOR SELECT
TO anon, authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.products p
        WHERE p.id = product_images.product_id
          AND p.status = 'active'
    )
);


-- ==========================================
-- 10. Database documentation
-- ==========================================

COMMENT ON TABLE public.categories IS
'NovaMart main product categories.';

COMMENT ON TABLE public.subcategories IS
'Product groups belonging to main categories.';

COMMENT ON TABLE public.products IS
'NovaMart product catalogue and inventory.';

COMMENT ON COLUMN public.products.price IS
'Product price in Nigerian kobo.';

COMMENT ON COLUMN public.products.compare_at_price IS
'Original product price in kobo before discount.';

COMMENT ON TABLE public.product_images IS
'Product photographs and image display order.';

COMMIT;