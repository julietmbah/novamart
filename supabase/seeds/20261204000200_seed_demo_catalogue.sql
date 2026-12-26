-- NovaMart demonstration catalogue: run only in development/staging.
-- Requires 20261204000100_create_product_catalogue.sql.
-- Product image references: https://github.com/Ovi/DummyJSON/blob/master/database/products.json
-- Demo prices, stock and descriptions are authored fixtures, not supplier offers.
-- Review image rights and replace with owned/licensed assets before commercial use.
-- Safe to rerun: existing rows are not overwritten; no deletion or stock reset.
-- One atomic statement; no session-local tables or intermediate commits.
DO $novamart_seed$
DECLARE
    d RECORD;
    v_category_id UUID;
    v_subcategory_id UUID;
    v_product_id UUID;
    v_processed INTEGER := 0;
BEGIN
    -- Serialize concurrent runs of this demo seed.
    PERFORM pg_advisory_xact_lock(hashtext('novamart-demo-catalogue-v1')::bigint);

    INSERT INTO public.categories (name, slug, description, image_url, sort_order)
    VALUES
    ('Electronics', 'electronics', 'Audio and everyday technology.', 'https://cdn.dummyjson.com/product-images/mobile-accessories/apple-airpods-max-silver/1.webp', 1),
    ('Fashion', 'fashion', 'Footwear and stylish accessories.', 'https://cdn.dummyjson.com/product-images/mens-shoes/puma-future-rider-trainers/1.webp', 2),
    ('Beauty', 'beauty', 'Makeup and fragrance essentials.', 'https://cdn.dummyjson.com/product-images/beauty/essence-mascara-lash-princess/1.webp', 3),
    ('Home & Lifestyle', 'home-lifestyle', 'Home décor, lighting and kitchen essentials.', 'https://cdn.dummyjson.com/product-images/home-decoration/house-showpiece-plant/1.webp', 4)
    ON CONFLICT (slug) DO NOTHING;

    INSERT INTO public.subcategories (category_id, name, slug, image_url, sort_order)
    SELECT c.id, v.name, v.slug, v.image_url, v.sort_order
    FROM (VALUES
    ('electronics', 'Audio & Headphones', 'audio', 'https://cdn.dummyjson.com/product-images/mobile-accessories/apple-airpods-max-silver/1.webp', 1),
    ('electronics', 'Charging Accessories', 'charging', 'https://cdn.dummyjson.com/product-images/mobile-accessories/apple-iphone-charger/1.webp', 2),
    ('fashion', 'Footwear', 'footwear', 'https://cdn.dummyjson.com/product-images/mens-shoes/puma-future-rider-trainers/1.webp', 1),
    ('fashion', 'Bags & Backpacks', 'bags', 'https://cdn.dummyjson.com/product-images/womens-bags/white-faux-leather-backpack/1.webp', 2),
    ('beauty', 'Makeup', 'makeup', 'https://cdn.dummyjson.com/product-images/beauty/essence-mascara-lash-princess/1.webp', 1),
    ('beauty', 'Fragrances', 'fragrances', 'https://cdn.dummyjson.com/product-images/fragrances/dolce-shine-eau-de/1.webp', 2),
    ('home-lifestyle', 'Home Décor', 'decor', 'https://cdn.dummyjson.com/product-images/home-decoration/house-showpiece-plant/1.webp', 1),
    ('home-lifestyle', 'Lighting', 'lighting', 'https://cdn.dummyjson.com/product-images/home-decoration/table-lamp/1.webp', 2),
    ('home-lifestyle', 'Kitchen Essentials', 'kitchen', 'https://cdn.dummyjson.com/product-images/kitchen-accessories/hand-blender/1.webp', 3)
    ) AS v(category_slug, name, slug, image_url, sort_order)
    JOIN public.categories c ON c.slug = v.category_slug
    ON CONFLICT (category_id, slug) DO NOTHING;

    -- The source data is scoped to this loop, not a temporary table.
    FOR d IN
        SELECT * FROM (VALUES
            ('electronics', 'audio', 'Apple AirPods Max Silver', 'apple-airpods-max-silver', 'NM-DEMO-001', 'Apple', 69500000, 74500000, 12, true, false, 'Silver over-ear headphones for music, calls and everyday listening.', '{"Colour": "Silver", "Type": "Over-ear headphones", "Connection": "Wireless"}', 'mobile-accessories/apple-airpods-max-silver', 1),
            ('electronics', 'audio', 'Apple HomePod Mini Cosmic Grey', 'apple-homepod-mini-cosmic-grey', 'NM-DEMO-002', 'Apple', 14500000, NULL, 18, false, true, 'Compact smart speaker for a desk, shelf or living room.', '{"Colour": "Cosmic grey", "Type": "Smart speaker"}', 'mobile-accessories/apple-homepod-mini-cosmic-grey', 1),
            ('electronics', 'charging', 'Apple iPhone Charger', 'apple-iphone-charger', 'NM-DEMO-003', 'Apple', 2850000, 3200000, 40, false, false, 'Charging accessory for compatible iPhone devices. Confirm connector compatibility before ordering.', '{"Type": "Charging accessory", "Compatibility": "Compatible iPhone devices"}', 'mobile-accessories/apple-iphone-charger', 2),
            ('electronics', 'charging', 'Apple MagSafe Battery Pack', 'apple-magsafe-battery-pack', 'NM-DEMO-004', 'Apple', 11200000, 12500000, 4, true, true, 'Magnetic portable battery accessory for compatible iPhone models.', '{"Type": "Portable battery pack", "Compatibility": "MagSafe-compatible iPhone"}', 'mobile-accessories/apple-magsafe-battery-pack', 2),
            ('electronics', 'audio', 'Beats Flex Wireless Earphones', 'beats-flex-wireless-earphones', 'NM-DEMO-005', 'Beats', 7800000, NULL, 25, false, true, 'Neckband-style wireless earphones for everyday listening on the move.', '{"Type": "In-ear earphones", "Connection": "Wireless"}', 'mobile-accessories/beats-flex-wireless-earphones', 1),
            ('fashion', 'footwear', 'Puma Future Rider Trainers', 'puma-future-rider-trainers', 'NM-DEMO-006', 'Puma', 6800000, 7900000, 20, true, true, 'Retro-inspired trainers for relaxed everyday outfits.', '{"Style": "Casual trainers", "Department": "Men"}', 'mens-shoes/puma-future-rider-trainers', 4),
            ('fashion', 'footwear', 'Nike Baseball Cleats', 'nike-baseball-cleats', 'NM-DEMO-007', 'Nike', 8500000, NULL, 8, false, false, 'Sports footwear intended for baseball. Check fit before purchase.', '{"Style": "Baseball cleats", "Department": "Men"}', 'mens-shoes/nike-baseball-cleats', 4),
            ('fashion', 'footwear', 'Off White Red Sports Sneakers', 'sports-sneakers-off-white-red', 'NM-DEMO-008', 'Off White', 5800000, 6500000, 0, false, false, 'Casual sneakers in an off-white and red colour combination.', '{"Colour": "Off-white and red", "Style": "Sneakers", "Department": "Men"}', 'mens-shoes/sports-sneakers-off-white-red', 4),
            ('fashion', 'bags', 'White Faux Leather Backpack', 'white-faux-leather-backpack', 'NM-DEMO-009', NULL, 3200000, 3900000, 15, true, true, 'White backpack for carrying everyday personal essentials.', '{"Colour": "White", "Material": "Faux leather", "Department": "Women"}', 'womens-bags/white-faux-leather-backpack', 3),
            ('fashion', 'bags', 'Black Handbag', 'women-handbag-black', 'NM-DEMO-010', NULL, 3450000, NULL, 22, false, false, 'Black handbag with a versatile look for day-to-day styling.', '{"Colour": "Black", "Department": "Women", "Type": "Handbag"}', 'womens-bags/women-handbag-black', 3),
            ('beauty', 'makeup', 'Essence Mascara Lash Princess', 'essence-mascara-lash-princess', 'NM-DEMO-011', 'Essence', 950000, 1100000, 35, true, false, 'Mascara for adding definition to lashes in an everyday makeup routine.', '{"Type": "Mascara", "Application": "Lashes"}', 'beauty/essence-mascara-lash-princess', 1),
            ('beauty', 'makeup', 'Eyeshadow Palette with Mirror', 'eyeshadow-palette-with-mirror', 'NM-DEMO-012', NULL, 1850000, NULL, 24, false, true, 'Eyeshadow palette with a mirror for experimenting with different eye looks.', '{"Type": "Eyeshadow palette", "Mirror": "Included"}', 'beauty/eyeshadow-palette-with-mirror', 1),
            ('beauty', 'makeup', 'Setting Powder', 'powder-canister', 'NM-DEMO-013', NULL, 1250000, 1450000, 18, false, false, 'Face powder for finishing a makeup look.', '{"Type": "Face powder"}', 'beauty/powder-canister', 1),
            ('beauty', 'makeup', 'Red Lipstick', 'red-lipstick', 'NM-DEMO-014', NULL, 850000, NULL, 30, false, true, 'Classic red lip colour for everyday or occasion makeup.', '{"Colour": "Red", "Type": "Lipstick"}', 'beauty/red-lipstick', 1),
            ('beauty', 'fragrances', 'Dolce Shine Eau de Parfum', 'dolce-shine-eau-de', 'NM-DEMO-015', 'Dolce & Gabbana', 9500000, 11000000, 6, true, false, 'A fruity floral fragrance for personal wear and gifting.', '{"Type": "Eau de parfum", "Fragrance family": "Fruity floral"}', 'fragrances/dolce-shine-eau-de', 3),
            ('home-lifestyle', 'decor', 'Decorative Artificial Plant', 'house-showpiece-plant', 'NM-DEMO-016', NULL, 2200000, 2600000, 21, false, true, 'Artificial greenery for styling shelves, desks and indoor spaces.', '{"Type": "Artificial plant", "Use": "Indoor décor"}', 'home-decoration/house-showpiece-plant', 3),
            ('home-lifestyle', 'decor', 'Decorative Plant Pot', 'plant-pot', 'NM-DEMO-017', NULL, 1450000, NULL, 16, false, false, 'Decorative container for displaying a favourite plant.', '{"Type": "Plant pot"}', 'home-decoration/plant-pot', 4),
            ('home-lifestyle', 'lighting', 'Table Lamp', 'table-lamp', 'NM-DEMO-018', NULL, 3850000, 4500000, 4, true, true, 'Decorative table lamp for a bedside table or workspace.', '{"Type": "Table lamp", "Use": "Indoor lighting"}', 'home-decoration/table-lamp', 1),
            ('home-lifestyle', 'kitchen', 'Hand Blender', 'hand-blender', 'NM-DEMO-019', NULL, 3950000, NULL, 12, false, false, 'Handheld kitchen appliance for blending ingredients and preparing meals.', '{"Type": "Hand blender", "Use": "Food preparation"}', 'kitchen-accessories/hand-blender', 1),
            ('home-lifestyle', 'kitchen', 'Microwave Oven', 'microwave-oven', 'NM-DEMO-020', NULL, 13500000, 15000000, 9, true, false, 'Countertop microwave for everyday reheating and food preparation.', '{"Type": "Microwave oven", "Installation": "Countertop"}', 'kitchen-accessories/microwave-oven', 4)
        ) AS fixture(
            category_slug, subcategory_slug, name, slug, sku, brand,
            price, compare_at_price, stock_quantity, is_featured,
            is_new_arrival, description, specifications, image_path, image_count
        )
    LOOP
        IF EXISTS (
            SELECT 1 FROM public.products p
            WHERE (p.slug = d.slug OR p.sku = d.sku)
              AND (p.slug <> d.slug OR p.sku <> d.sku)
        ) THEN
            RAISE EXCEPTION 'Demo product slug/SKU conflict: %. No seed changes committed.', d.slug;
        END IF;

        SELECT c.id, s.id
        INTO STRICT v_category_id, v_subcategory_id
        FROM public.categories c
        JOIN public.subcategories s ON s.category_id = c.id
        WHERE c.slug = d.category_slug AND s.slug = d.subcategory_slug;

        INSERT INTO public.products (
            category_id, subcategory_id, name, slug, sku, brand,
            short_description, description, price, compare_at_price,
            stock_quantity, status, is_featured, is_new_arrival, specifications
        ) VALUES (
            v_category_id, v_subcategory_id, d.name, d.slug, d.sku, d.brand,
            d.description, d.description, d.price, d.compare_at_price,
            d.stock_quantity, 'active', d.is_featured, d.is_new_arrival,
            d.specifications::jsonb
        ) ON CONFLICT (slug) DO NOTHING;

        -- Confirm the matching product exists, including on repeat runs.
        SELECT p.id INTO STRICT v_product_id
        FROM public.products p
        WHERE p.slug = d.slug AND p.sku = d.sku;

        -- Preserve existing galleries; add images only when none exist.
        INSERT INTO public.product_images (
            product_id, image_url, alt_text, is_primary, sort_order
        )
        SELECT v_product_id,
            'https://cdn.dummyjson.com/product-images/' || d.image_path || '/' || n.photo || '.webp',
            d.name || CASE WHEN n.photo = 1 THEN ' - product view'
                           ELSE ' - alternate view ' || n.photo END,
            n.photo = 1, n.photo - 1
        FROM generate_series(1, d.image_count) AS n(photo)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.product_images i WHERE i.product_id = v_product_id
        )
        ON CONFLICT DO NOTHING;

        v_processed := v_processed + 1;
    END LOOP;

    IF v_processed <> 20 THEN
        RAISE EXCEPTION 'Expected 20 demo products; processed %.', v_processed;
    END IF;

    RAISE NOTICE 'NovaMart catalogue seed completed: % demo products verified.', v_processed;
END;
$novamart_seed$;
