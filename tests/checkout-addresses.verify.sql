-- Development Supabase only. Requires two verified test accounts with room for two addresses.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$
DECLARE a uuid; b uuid; aid uuid; bid uuid; first_default uuid; denied boolean; payload jsonb;
BEGIN
  SELECT id INTO a FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) AND (SELECT count(*) FROM public.customer_addresses WHERE user_id=u.id)<19 ORDER BY id LIMIT 1;
  SELECT id INTO b FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) AND id<>a AND (SELECT count(*) FROM public.customer_addresses WHERE user_id=u.id)<19 ORDER BY id LIMIT 1;
  IF a IS NULL OR b IS NULL THEN RAISE EXCEPTION 'Two verified test accounts with room for addresses are required.'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.customer_addresses'::regclass) OR has_table_privilege('authenticated','public.customer_addresses','INSERT,UPDATE,DELETE') OR has_table_privilege('anon','public.customer_addresses','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('anon','public.mutate_customer_address(uuid,jsonb)','EXECUTE') OR NOT has_function_privilege('authenticated','public.mutate_customer_address(uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'FAIL: address permissions'; END IF;
  payload:=jsonb_build_object('kind','add','label','Test '||left(gen_random_uuid()::text,12),'name','Test Customer','phone','08012345678','address1','10 Test Street','address2','','city','Ikeja','state','Lagos','postal','');
  PERFORM set_config('request.jwt.claim.sub',a::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
  IF auth.uid() IS DISTINCT FROM a THEN RAISE EXCEPTION 'FAIL: identity'; END IF;
  PERFORM public.mutate_customer_address(a,payload);PERFORM public.mutate_customer_address(a,payload);
  SELECT id INTO aid FROM public.customer_addresses WHERE user_id=a AND label=payload->>'label';
  IF aid IS NULL OR (SELECT count(*) FROM public.customer_addresses WHERE user_id=a AND label=payload->>'label')<>1 THEN RAISE EXCEPTION 'FAIL: create/retry'; END IF;
  PERFORM public.mutate_customer_address(a,jsonb_build_object('kind','default','id',aid));
  SELECT id INTO first_default FROM public.customer_addresses WHERE user_id=a AND is_default;
  IF first_default IS DISTINCT FROM aid THEN RAISE EXCEPTION 'FAIL: default'; END IF;
  PERFORM public.mutate_customer_address(a,payload||jsonb_build_object('kind','edit','id',aid,'city','Lekki'));
  IF NOT EXISTS(SELECT 1 FROM public.customer_addresses WHERE id=aid AND city='Lekki') THEN RAISE EXCEPTION 'FAIL: edit'; END IF;
  denied:=false;BEGIN PERFORM public.mutate_customer_address(b,payload);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: cross-user mutation'; END IF;
  PERFORM set_config('request.jwt.claim.sub',b::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  IF EXISTS(SELECT 1 FROM public.customer_addresses WHERE id=aid OR user_id<>b) THEN RAISE EXCEPTION 'FAIL: cross-user read'; END IF;
  denied:=false;BEGIN PERFORM public.mutate_customer_address(b,jsonb_build_object('kind','delete','id',aid));EXCEPTION WHEN raise_exception THEN denied:=true;END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: cross-user delete'; END IF;
  PERFORM public.mutate_customer_address(b,payload);
  SELECT id INTO bid FROM public.customer_addresses WHERE user_id=b AND label=payload->>'label';
  IF bid IS NULL THEN RAISE EXCEPTION 'FAIL: customer B create'; END IF;
  PERFORM public.mutate_customer_address(b,jsonb_build_object('kind','delete','id',bid));
  IF EXISTS(SELECT 1 FROM public.customer_addresses WHERE id=bid) THEN RAISE EXCEPTION 'FAIL: delete'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS(SELECT 1 FROM public.customer_addresses WHERE id=aid AND user_id=a) THEN RAISE EXCEPTION 'FAIL: customer A address changed by B'; END IF;
END; $$;
ROLLBACK;
SELECT 'PASS - Phase 5.3 address security and management checks; changes rolled back' AS result;
