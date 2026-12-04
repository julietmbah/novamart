-- Demo/staging only. Requires original catalogue seed and variant migration.
-- Demo sizes/prices/stock are fixtures, not supplier specifications.
-- Adds one clothing product; does not invent alternate colour photographs.
DO $seed$
DECLARE
  fashion_id uuid;
  clothing_id uuid;
  shirt_id uuid;
  product_row record;
  v record;
  i integer;
  n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('novamart-demo-variants-v1'));
  SELECT id INTO STRICT fashion_id FROM public.categories WHERE slug = 'fashion';
  INSERT INTO public.subcategories(category_id,name,slug,sort_order,image_url)
  VALUES(fashion_id,'Clothing','clothing',3,'https://cdn.dummyjson.com/product-images/mens-shirts/blue-&-black-check-shirt/1.webp')
  ON CONFLICT(category_id,slug) DO NOTHING;
  SELECT id INTO STRICT clothing_id FROM public.subcategories WHERE category_id=fashion_id AND slug='clothing';
  IF EXISTS(SELECT 1 FROM public.products WHERE (slug='blue-black-check-shirt' OR sku='NM-DEMO-021') AND (slug<>'blue-black-check-shirt' OR sku<>'NM-DEMO-021')) THEN
    RAISE EXCEPTION 'Demo shirt identity conflict';
  END IF;
  INSERT INTO public.products(category_id,subcategory_id,name,slug,sku,short_description,description,price,compare_at_price,stock_quantity,status,is_new_arrival,specifications)
  VALUES(fashion_id,clothing_id,'Blue & Black Check Shirt','blue-black-check-shirt','NM-DEMO-021','A casual checked shirt for everyday styling.','A blue and black checked shirt that pairs easily with jeans or chinos. Choose a demonstration size before purchasing.',1850000,2200000,20,'active',true,'{"Pattern":"Check","Department":"Men","Size system":"International (INT)"}'::jsonb)
  ON CONFLICT(slug) DO NOTHING;
  SELECT id INTO STRICT shirt_id FROM public.products WHERE sku='NM-DEMO-021' AND slug='blue-black-check-shirt';
  IF NOT EXISTS(SELECT 1 FROM public.product_images WHERE product_id=shirt_id) THEN
    INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
    SELECT shirt_id,'https://cdn.dummyjson.com/product-images/mens-shirts/blue-&-black-check-shirt/'||g||'.webp','Blue and black check shirt - view '||g,g=1,g-1 FROM generate_series(1,4) g;
  END IF;
  FOR v IN SELECT * FROM (VALUES
    ('NM-DEMO-006','puma-future-rider-trainers',ARRAY['39','40','41','42','43','44']::text[],NULL::text,NULL::text,'EU'),
    ('NM-DEMO-007','nike-baseball-cleats',ARRAY['40','41','42','43','44'],NULL,NULL,'EU'),
    ('NM-DEMO-008','sports-sneakers-off-white-red',ARRAY['39','40','41','42','43'],'Off-white / Red','#B93838','EU'),
    ('NM-DEMO-009','white-faux-leather-backpack',ARRAY['One size'],'White','#FFFFFF','BAG'),
    ('NM-DEMO-010','women-handbag-black',ARRAY['One size'],'Black','#222222','BAG'),
    ('NM-DEMO-021','blue-black-check-shirt',ARRAY['S','M','L','XL','XXL'],'Blue / Black','#304C72','INT')
  ) AS fixtures(sku,slug,sizes,colour,hex,system)
  LOOP
    SELECT * INTO STRICT product_row FROM public.products WHERE sku=v.sku AND slug=v.slug FOR UPDATE;
    -- Preserve existing variant configurations and inventory on reruns.
    IF NOT EXISTS(SELECT 1 FROM public.product_variants WHERE product_id=product_row.id) THEN
      n := cardinality(v.sizes);
      FOR i IN 1..n LOOP
        INSERT INTO public.product_variants(product_id,sku,options,colour_hex,size_system,price,compare_at_price,stock_quantity,sort_order)
        VALUES(product_row.id,v.sku||'-V'||i,jsonb_strip_nulls(jsonb_build_object('size',v.sizes[i],'colour',v.colour)),v.hex,v.system,product_row.price,product_row.compare_at_price,product_row.stock_quantity/n+CASE WHEN i<=product_row.stock_quantity%n THEN 1 ELSE 0 END,i-1);
      END LOOP;
      UPDATE public.products SET has_variants=true WHERE id=product_row.id;
    END IF;
  END LOOP;
END;
$seed$;
