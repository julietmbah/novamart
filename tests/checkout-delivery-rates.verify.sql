-- Run as database owner in the SQL Editor. Everything below is rolled back.
BEGIN;
DO $test$
DECLARE f regprocedure := 'public.manage_shipping_method(text,text,text,integer,text,integer,integer,boolean)'::regprocedure;
  k text := 'phase54-verify-'||replace(gen_random_uuid()::text,'-','');
  first_id uuid; second_id uuid; r text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.shipping_methods'::regclass) THEN RAISE EXCEPTION 'RLS is disabled'; END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_function_privilege(r,f,'EXECUTE') OR has_table_privilege(r,'public.shipping_methods','INSERT') OR has_table_privilege(r,'public.shipping_methods','UPDATE') OR has_table_privilege(r,'public.shipping_methods','DELETE') THEN RAISE EXCEPTION 'Unexpected customer write permission: %',r; END IF;
    IF NOT has_table_privilege(r,'public.shipping_methods','SELECT') THEN RAISE EXCEPTION 'Missing customer read permission: %',r; END IF;
  END LOOP;
  IF NOT has_function_privilege('service_role',f,'EXECUTE') THEN RAISE EXCEPTION 'Service role lacks management permission'; END IF;
  first_id := public.manage_shipping_method(k,'Temporary verification',NULL,150000,'Lagos',2,4,true);
  second_id := public.manage_shipping_method(k,'Temporary verification revised',NULL,0,'Lagos',0,0,true);
  IF first_id IS DISTINCT FROM second_id OR NOT EXISTS(SELECT 1 FROM public.shipping_methods WHERE id=first_id AND fee_kobo=0 AND min_delivery_days=0 AND is_active) THEN RAISE EXCEPTION 'Rate update failed'; END IF;
  BEGIN
    PERFORM public.manage_shipping_method(k,'Invalid',NULL,-1,'Lagos',1,2,true);
    RAISE EXCEPTION 'Negative fee was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.manage_shipping_method(k,'Invalid',NULL,100,'London',1,2,true);
    RAISE EXCEPTION 'Invalid destination was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.manage_shipping_method(k,'Invalid',NULL,100,'Lagos',3,2,true);
    RAISE EXCEPTION 'Invalid delivery days were accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.manage_shipping_method(k,'Temporary verification disabled',NULL,0,'Lagos',0,0,false);
  IF NOT EXISTS(SELECT 1 FROM public.shipping_methods WHERE id=first_id AND NOT is_active) THEN RAISE EXCEPTION 'Disabling failed'; END IF;
  PERFORM public.manage_shipping_method(k||'-national','Temporary nationwide verification',NULL,200000,NULL,2,5,true);
  PERFORM set_config('novamart.phase54_test_code',k,true);
END;
$test$;
SET LOCAL ROLE anon;
DO $test$
DECLARE k text := current_setting('novamart.phase54_test_code');
BEGIN
  IF EXISTS(SELECT 1 FROM public.shipping_methods WHERE code=k) THEN RAISE EXCEPTION 'Inactive rate visible to guest'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.shipping_methods WHERE code=k||'-national' AND destination_state IS NULL) THEN RAISE EXCEPTION 'Active nationwide rate not visible to guest'; END IF;
END;
$test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE k text := current_setting('novamart.phase54_test_code');
BEGIN
  IF EXISTS(SELECT 1 FROM public.shipping_methods WHERE code=k) THEN RAISE EXCEPTION 'Inactive rate visible to customer'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.shipping_methods WHERE code=k||'-national') THEN RAISE EXCEPTION 'Active rate not visible to customer'; END IF;
END;
$test$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS - Phase 5.4 delivery rates and permissions; changes rolled back' AS result;
