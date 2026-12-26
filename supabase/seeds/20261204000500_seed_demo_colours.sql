-- Demo/staging only. Requires the original catalogue and variant seeds.
-- Alternate colours, stock and prices are demonstration fixtures, not supplier offers.
-- Original photos are retained; alternate colour photos are not provided.
-- Rerunnable: original quantities/prices are unchanged; existing new rows are not reset.
DO $seed$
DECLARE
  fixture record;
  base record;
  target_id uuid;
  i integer;
  colour_options jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('novamart-demo-colours-v1'));
  FOR fixture IN SELECT * FROM (VALUES
    ('NM-DEMO-006','puma-future-rider-trainers',ARRAY['Black','White','Navy Blue']::text[],ARRAY['#222222','#FFFFFF','#243958']::text[]),
    ('NM-DEMO-007','nike-baseball-cleats',ARRAY['Black','White','Red'],ARRAY['#222222','#FFFFFF','#B93838']),
    ('NM-DEMO-008','sports-sneakers-off-white-red',ARRAY['Black','White','Navy Blue'],ARRAY['#222222','#FFFFFF','#243958']),
    ('NM-DEMO-009','white-faux-leather-backpack',ARRAY['Black','Brown','Beige'],ARRAY['#222222','#80543C','#D9C7AB']),
    ('NM-DEMO-010','women-handbag-black',ARRAY['Brown','Cream','Burgundy'],ARRAY['#80543C','#F0E5CF','#803047']),
    ('NM-DEMO-021','blue-black-check-shirt',ARRAY['Red / Black','Green / Black','Grey / Black'],ARRAY['#B93838','#527C61','#707780'])
  ) AS f(sku,slug,colours,hexes)
  LOOP
    SELECT id INTO STRICT target_id FROM public.products WHERE sku=fixture.sku AND slug=fixture.slug AND has_variants FOR UPDATE;
    -- Two original shoe samples had sizes only. Name their original colour
    -- honestly rather than guessing the colour of a photograph.
    UPDATE public.product_variants v
    SET options=v.options || jsonb_build_object('colour','As pictured')
    WHERE v.product_id=target_id AND v.sku ~ ('^'||fixture.sku||'-V[0-9]+$')
      AND NOT (v.options ? 'colour');
    IF NOT EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id=target_id AND v.sku ~ ('^'||fixture.sku||'-V[0-9]+$')) THEN
      RAISE EXCEPTION 'Missing original demo variants for %', fixture.sku;
    END IF;
    FOR base IN SELECT v.* FROM public.product_variants v
      WHERE v.product_id=target_id AND v.sku ~ ('^'||fixture.sku||'-V[0-9]+$')
    LOOP
      FOR i IN 1..cardinality(fixture.colours) LOOP
        colour_options := base.options || jsonb_build_object('colour',fixture.colours[i]);
        INSERT INTO public.product_variants(product_id,sku,options,colour_hex,size_system,price,compare_at_price,stock_quantity,is_active,sort_order)
        VALUES(target_id,base.sku||'-C'||i,colour_options,fixture.hexes[i],base.size_system,base.price,base.compare_at_price,
          3 + (base.sort_order+i)%4,true,100*i+base.sort_order)
        ON CONFLICT(product_id,options) DO NOTHING;
      END LOOP;
    END LOOP;
  END LOOP;
END;
$seed$;
