-- Phase 5.4. Reuses shipping_methods; no commercial prices or records are seeded.
-- Run in the SQL Editor as the database owner. Future admin APIs must authorize
-- their administrator before using the service role. Never expose that key.
BEGIN;
CREATE OR REPLACE FUNCTION public.manage_shipping_method(
  p_code text, p_name text, p_description text, p_fee_kobo integer,
  p_destination_state text, p_min_days integer, p_max_days integer,
  p_is_active boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_code IS NULL OR length(p_code)>80 OR p_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100
     OR length(coalesce(p_description,''))>500
     OR p_fee_kobo IS NULL OR p_fee_kobo<0
     OR p_min_days IS NULL OR p_max_days IS NULL OR p_min_days<0
     OR p_max_days<p_min_days OR p_max_days>365
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Check the delivery name, fee, and estimated delivery days.' USING ERRCODE='22023';
  END IF;
  IF p_destination_state IS NOT NULL AND NOT (p_destination_state = ANY(ARRAY[
    'Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'
  ]::text[])) THEN
    RAISE EXCEPTION 'Choose a Nigerian state or NULL for nationwide delivery.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.shipping_methods(code,name,description,fee_kobo,currency,destination_state,min_delivery_days,max_delivery_days,is_active)
  VALUES(p_code,btrim(p_name),nullif(btrim(p_description),''),p_fee_kobo,'NGN',p_destination_state,p_min_days,p_max_days,p_is_active)
  ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,fee_kobo=EXCLUDED.fee_kobo,
    destination_state=EXCLUDED.destination_state,min_delivery_days=EXCLUDED.min_delivery_days,max_delivery_days=EXCLUDED.max_delivery_days,is_active=EXCLUDED.is_active
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.manage_shipping_method(text,text,text,integer,text,integer,integer,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_shipping_method(text,text,text,integer,text,integer,integer,boolean) TO service_role;
COMMENT ON FUNCTION public.manage_shipping_method(text,text,text,integer,text,integer,integer,boolean) IS 'Database operator/service role only: create or edit a delivery option by stable code. Set active=false to disable. Fees in NGN kobo.';
COMMIT;
