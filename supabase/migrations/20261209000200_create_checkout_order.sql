-- Phase 5.5: create an unpaid order atomically. No stock reservation or payment.
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS checkout_fingerprint text CHECK (checkout_fingerprint ~ '^[0-9a-f]{64}$');
CREATE OR REPLACE FUNCTION public.create_checkout_order(p_user uuid,p_key uuid,p_fingerprint text,p_details jsonb,p_shipping jsonb,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  o public.orders%ROWTYPE;
  s public.shipping_methods%ROWTYPE;
  p public.products%ROWTYPE;
  v public.product_variants%ROWTYPE;
  l record;
  actual_cart jsonb;
  requested_cart jsonb;
  price integer;
  stock integer;
  sku_value text;
  opts jsonb;
  img text;
  subtotal bigint := 0;
  snapshots jsonb := '[]'::jsonb;
BEGIN
  IF p_key IS NULL OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR
     jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR jsonb_typeof(p_shipping) IS DISTINCT FROM 'object' OR
     jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_CHECKOUT' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 50 OR octet_length(p_details::text)>4000 OR octet_length(p_shipping::text)>4000 OR octet_length(p_lines::text)>20000 THEN RAISE EXCEPTION 'INVALID_CHECKOUT' USING ERRCODE='22023'; END IF;
  IF p_user IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id=p_user AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'SESSION_CHANGED' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text, 55));
  SELECT * INTO o FROM public.orders WHERE checkout_key=p_key;
  IF FOUND THEN
    IF o.user_id IS DISTINCT FROM p_user OR o.checkout_fingerprint IS DISTINCT FROM p_fingerprint THEN RAISE EXCEPTION 'CHECKOUT_KEY_USED' USING ERRCODE='P0001'; END IF;
    RETURN jsonb_build_object('orderNumber',o.order_reference,'totalKobo',o.total_kobo,'status',o.status,'paymentStatus',o.payment_status);
  END IF;
  IF (p_details->>'state') IS NULL OR NOT ((p_details->>'state')=ANY(ARRAY['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'])) THEN RAISE EXCEPTION 'INVALID_CHECKOUT' USING ERRCODE='22023'; END IF;
  IF (p_details->>'email') IS NULL OR (p_details->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR (p_details->>'phone') IS NULL OR (p_details->>'phone') !~ '^\+?[0-9 ()-]+$' OR length(regexp_replace(p_details->>'phone','[^0-9]','','g')) NOT BETWEEN 10 AND 15 THEN RAISE EXCEPTION 'INVALID_CHECKOUT' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_lines) AS x("productId" uuid,"variantId" uuid,quantity integer,"expectedPrice" integer) WHERE x."productId" IS NULL OR x.quantity IS NULL OR x.quantity NOT BETWEEN 1 AND 99 OR x."expectedPrice" IS NULL OR x."expectedPrice"<=0) OR EXISTS (SELECT 1 FROM jsonb_to_recordset(p_lines) AS x("productId" uuid,"variantId" uuid) GROUP BY x."productId",x."variantId" HAVING count(*)>1) THEN RAISE EXCEPTION 'INVALID_CHECKOUT' USING ERRCODE='22023'; END IF;
  -- Compare against the currently saved cart, not a stale browser snapshot.
  IF p_user IS NOT NULL THEN
    SELECT items INTO actual_cart FROM public.customer_shopping WHERE user_id=p_user FOR SHARE;
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',x."productId",'variantId',x."variantId",'quantity',x.quantity) ORDER BY x."productId",x."variantId"),'[]'::jsonb) INTO requested_cart FROM jsonb_to_recordset(p_lines) AS x("productId" uuid,"variantId" uuid,quantity integer);
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',x."productId",'variantId',x."variantId",'quantity',x.quantity) ORDER BY x."productId",x."variantId"),'[]'::jsonb) INTO actual_cart FROM jsonb_to_recordset(coalesce(actual_cart,'[]'::jsonb)) AS x("productId" uuid,"variantId" uuid,quantity integer);
    IF actual_cart IS DISTINCT FROM requested_cart THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
  END IF;
  SELECT * INTO s FROM public.shipping_methods WHERE id=(p_shipping->>'id')::uuid FOR SHARE;
  IF NOT FOUND OR NOT s.is_active OR s.currency<>'NGN' OR (s.destination_state IS NOT NULL AND lower(btrim(s.destination_state))<>lower(p_details->>'state') AND NOT (p_details->>'state'='FCT' AND lower(btrim(s.destination_state)) IN ('abuja','federal capital territory','fct abuja','abuja fct'))) OR s.destination_state IS DISTINCT FROM (p_shipping->>'destination_state') OR s.fee_kobo IS DISTINCT FROM (p_shipping->>'fee_kobo')::integer OR s.name IS DISTINCT FROM p_shipping->>'name' OR s.code IS DISTINCT FROM p_shipping->>'code' OR s.description IS DISTINCT FROM p_shipping->>'description' OR s.min_delivery_days IS DISTINCT FROM (p_shipping->>'min_delivery_days')::integer OR s.max_delivery_days IS DISTINCT FROM (p_shipping->>'max_delivery_days')::integer THEN RAISE EXCEPTION 'DELIVERY_CHANGED' USING ERRCODE='P0001'; END IF;
  -- Lock current catalogue rows in stable order while reading price and stock.
  FOR l IN SELECT * FROM jsonb_to_recordset(p_lines) AS x("productId" uuid,"variantId" uuid,quantity integer,"expectedPrice" integer) ORDER BY x."productId",x."variantId" LOOP
    SELECT * INTO p FROM public.products WHERE id=l."productId" FOR SHARE;
    IF NOT FOUND OR p.status<>'active' OR p.currency<>'NGN' THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    IF p.has_variants THEN
      SELECT * INTO v FROM public.product_variants WHERE id=l."variantId" AND product_id=p.id FOR SHARE;
      IF NOT FOUND OR NOT v.is_active THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
      price:=v.price;stock:=v.stock_quantity;sku_value:=v.sku;opts:=v.options;
    ELSE
      IF l."variantId" IS NOT NULL THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
      price:=p.price;stock:=p.stock_quantity;sku_value:=p.sku;opts:='{}'::jsonb;
    END IF;
    IF price IS DISTINCT FROM l."expectedPrice" OR stock<l.quantity THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    SELECT image_url INTO img FROM public.product_images WHERE product_id=p.id ORDER BY is_primary DESC,sort_order,id LIMIT 1;
    subtotal:=subtotal+price::bigint*l.quantity;
    snapshots:=snapshots||jsonb_build_array(jsonb_build_object('product_id',p.id,'variant_id',l."variantId",'product_name',p.name,'sku',sku_value,'variant_options',opts,'image_url',img,'unit_price_kobo',price,'quantity',l.quantity));
  END LOOP;
  INSERT INTO public.orders(user_id,checkout_key,checkout_fingerprint,contact_email,recipient_name,phone,address_line1,address_line2,city,state,postal_code,shipping_method_id,shipping_method_name,subtotal_kobo,shipping_kobo)
  VALUES(p_user,p_key,p_fingerprint,btrim(p_details->>'email'),btrim(p_details->>'name'),btrim(p_details->>'phone'),btrim(p_details->>'address1'),nullif(btrim(p_details->>'address2'),''),btrim(p_details->>'city'),p_details->>'state',nullif(btrim(p_details->>'postal'),''),s.id,s.name,subtotal,s.fee_kobo) RETURNING * INTO o;
  INSERT INTO public.order_items(order_id,product_id,variant_id,product_name,sku,variant_options,image_url,unit_price_kobo,quantity)
  SELECT o.id,x.product_id,x.variant_id,x.product_name,x.sku,x.variant_options,x.image_url,x.unit_price_kobo,x.quantity FROM jsonb_to_recordset(snapshots) AS x(product_id uuid,variant_id uuid,product_name text,sku text,variant_options jsonb,image_url text,unit_price_kobo integer,quantity integer);
  RETURN jsonb_build_object('orderNumber',o.order_reference,'totalKobo',o.total_kobo,'status',o.status,'paymentStatus',o.payment_status);
END;
$fn$;
REVOKE ALL ON FUNCTION public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb) TO service_role;
COMMENT ON FUNCTION public.create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb) IS 'Server only. Atomic unpaid checkout creation; same key and request fingerprint returns same receipt. Prices and stock verified, not reserved.';
COMMIT;
