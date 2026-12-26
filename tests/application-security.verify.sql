-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- DEVELOPMENT ONLY. Stop app, ngrok and email worker. Run as SQL editor owner.
-- Requires one verified ordinary customer and one active verified super admin.
-- Tests use temporary claims, membership changes and audited sessions; all roll back.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
DO $test$
DECLARE
 staff uuid; customer uuid; key1 uuid:=gen_random_uuid(); key2 uuid:=gen_random_uuid();
 key3 uuid:=gen_random_uuid(); key4 uuid:=gen_random_uuid(); key5 uuid:=gen_random_uuid();
 r record; t text; role_name text; privilege_name text; sig text; fn oid; denied boolean;
 read_public text[]:=ARRAY['categories','subcategories','products','product_variants','product_images','shipping_methods'];
 read_customer text[]:=ARRAY['profiles','customer_shopping','customer_addresses','orders','order_items'];
 secret_tables text[]:=ARRAY['customer_cart_merges','payments','inventory_reservations','payment_webhook_events','checkout_test_receipt_emails'];
 private_tables text[]:=ARRAY['members','role_permissions','audit_log','staff_sessions','catalogue_skus','product_image_objects','order_status_history','order_fulfilment','order_fulfilment_history'];
 staff_rpcs text[]:=ARRAY['admin_mfa_eligible()','admin_session()','admin_has_permission(text)','admin_record_signin()','admin_end_session()','admin_revoke_my_sessions()',
 'admin_dashboard_analytics(integer)','admin_list_products(text,text,uuid,text,text,integer,integer)','admin_product_form_options()',
 'admin_create_product_draft(text,text,text,uuid,uuid,text,text,text,integer,integer,integer,integer)','admin_get_product_for_edit(uuid)',
 'admin_update_product_info(uuid,text,text,text,text,uuid,uuid,text,text,text)','admin_get_product_images(uuid)',
 'admin_reserve_product_image(uuid,text,text,uuid)','admin_attach_product_image(uuid,text,text)','admin_cancel_product_image(text)',
 'admin_change_product_image(uuid,text,uuid,text,text)','admin_retired_product_images(uuid)','admin_image_object_allowed(text,text)',
 'admin_get_product_inventory(uuid)','admin_save_product_pricing(uuid,text,integer,integer,integer,integer)',
 'admin_save_product_variant(uuid,text,uuid,text,jsonb,text,text,integer,integer,integer,boolean,boolean)',
 'admin_get_product_publication(uuid)','admin_change_product_status(uuid,text,text)','admin_list_orders(text,text,text,text,integer,text,integer,integer)',
 'admin_get_order_detail(uuid)','admin_get_order_management(uuid)','admin_change_order_status(uuid,text,timestamptz,text,text)',
 'admin_get_order_fulfilment(uuid)','admin_save_order_fulfilment(uuid,text,timestamptz,integer,text,date)','admin_list_order_fulfilment(text,text,text,integer,integer)'];
 customer_rpcs text[]:=ARRAY['customer_session_allowed()','mutate_customer_shopping(uuid,jsonb)','mutate_customer_address(uuid,jsonb)',
 'list_customer_orders(text,text,integer,integer)','get_customer_order_detail(text)','list_customer_test_payments(text,text,integer,integer)'];
 service_rpcs text[]:=ARRAY['create_checkout_order(uuid,uuid,text,jsonb,jsonb,jsonb)','begin_checkout_test_payment(uuid,uuid,text)',
 'record_verified_test_payment(uuid,uuid,text,bigint,text)','process_checkout_test_webhook(text,bigint,text,text)','expire_checkout_test_reservations()',
 'get_checkout_test_receipt(uuid,uuid,text)','claim_checkout_test_receipt_email(text[])','finish_checkout_test_receipt_email(uuid,uuid,text,text)',
 'manage_shipping_method(text,text,text,integer,text,integer,integer,boolean)'];
BEGIN
 SELECT m.user_id INTO staff FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
   WHERE m.active AND m.role='super_admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 SELECT u.id INTO customer FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM novamart_admin.members m WHERE m.user_id=u.id) ORDER BY u.id LIMIT 1;
 IF staff IS NULL OR customer IS NULL THEN RAISE EXCEPTION 'This test needs a verified customer and an active verified super administrator.'; END IF;
 -- RLS + exact direct table/column permissions on all application tables.
 FOREACH t IN ARRAY read_public||read_customer||secret_tables LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||t) AND c.relrowsecurity) THEN RAISE EXCEPTION 'FAIL: missing RLS on %',t; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
     IF has_table_privilege(role_name,'public.'||t,'SELECT') IS DISTINCT FROM (t=ANY(read_public) OR (role_name='authenticated' AND t=ANY(read_customer)))
       OR (NOT (t=ANY(read_public) OR (role_name='authenticated' AND t=ANY(read_customer))) AND has_any_column_privilege(role_name,'public.'||t,'SELECT'))
     THEN RAISE EXCEPTION 'FAIL: direct read grant on % for %',t,role_name; END IF;
     FOREACH privilege_name IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
       IF has_table_privilege(role_name,'public.'||t,privilege_name) OR
          (privilege_name IN ('INSERT','UPDATE','REFERENCES') AND NOT (role_name='authenticated' AND t='profiles' AND privilege_name='UPDATE')
            AND has_any_column_privilege(role_name,'public.'||t,privilege_name))
       THEN RAISE EXCEPTION 'FAIL: direct % on % for %',privilege_name,t,role_name; END IF;
     END LOOP;
   END LOOP;
 END LOOP;
 FOR r IN SELECT attname FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attnum>0 AND NOT attisdropped LOOP
   IF has_column_privilege('authenticated','public.profiles',r.attname,'UPDATE') IS DISTINCT FROM (r.attname IN ('full_name','phone','avatar_url'))
   THEN RAISE EXCEPTION 'FAIL: profile update column %',r.attname; END IF;
 END LOOP;
 FOREACH t IN ARRAY private_tables LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('novamart_admin.'||t) AND c.relrowsecurity) THEN RAISE EXCEPTION 'FAIL: private RLS %',t; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_table_privilege(role_name,'novamart_admin.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_any_column_privilege(role_name,'novamart_admin.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
     THEN RAISE EXCEPTION 'FAIL: private table grant on % for %',t,role_name; END IF;
   END LOOP;
 END LOOP;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_schema_privilege(role_name,'private','USAGE,CREATE') OR has_schema_privilege(role_name,'novamart_admin','USAGE,CREATE')
     OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('private','novamart_admin') AND has_function_privilege(role_name,p.oid,'EXECUTE'))
   THEN RAISE EXCEPTION 'FAIL: private schema or function access for %',role_name; END IF;
 END LOOP;
 FOREACH sig IN ARRAY staff_rpcs||customer_rpcs||service_rpcs||ARRAY['checkout_available_stock(uuid[])'] LOOP
   fn:=to_regprocedure('public.'||sig);
   IF fn IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fn AND proconfig @> ARRAY['search_path=""']
     AND (prosecdef OR sig LIKE 'manage_shipping_method(%')) THEN RAISE EXCEPTION 'FAIL: missing or unsafe RPC %',sig; END IF;
   IF has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM (sig='checkout_available_stock(uuid[])')
     OR has_function_privilege('authenticated',fn,'EXECUTE') IS DISTINCT FROM (sig=ANY(staff_rpcs) OR sig=ANY(customer_rpcs) OR sig='checkout_available_stock(uuid[])')
     OR has_function_privilege('service_role',fn,'EXECUTE') IS DISTINCT FROM (sig=ANY(service_rpcs) OR sig='checkout_available_stock(uuid[])')
   THEN RAISE EXCEPTION 'FAIL: incorrect RPC execution grant %',sig; END IF;
 END LOOP;

 -- A customer cannot obtain staff access even by directly calling the RPC.
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM set_config('request.jwt.claim.sub',customer::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key1)::text,true);
 IF NOT public.customer_session_allowed() OR public.admin_record_signin() OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: customer escalation'; END IF;
 EXECUTE 'RESET ROLE';

 -- Fresh session, then expiry. The same session ID cannot be registered again.
 PERFORM set_config('request.jwt.claim.sub',staff::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key1)::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: fresh staff registration'; END IF;
 IF NOT public.admin_has_permission('orders.manage') THEN RAISE EXCEPTION 'FAIL: fresh staff permission'; END IF;
 EXECUTE 'RESET ROLE';
 UPDATE novamart_admin.staff_sessions SET signed_in_at=statement_timestamp()-interval '12 hours 1 second' WHERE session_id=key1;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_record_signin() OR public.admin_session() IS NOT NULL OR public.admin_has_permission('orders.manage')
 THEN RAISE EXCEPTION 'FAIL: expired grant renewed'; END IF;
 denied:=false;
 BEGIN PERFORM public.admin_get_order_detail(gen_random_uuid()); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'FAIL: expired staff read'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key2)::text,true);
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: fresh login after expiry'; END IF;
 IF public.admin_session() IS NULL THEN RAISE EXCEPTION 'FAIL: fresh grant after expiry'; END IF;
 EXECUTE 'RESET ROLE';
 -- Leaving metadata unchanged must not revoke current access.
 UPDATE novamart_admin.members SET active=active WHERE user_id=staff;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_session() IS NULL THEN RAISE EXCEPTION 'FAIL: no-op membership update'; END IF;
 EXECUTE 'RESET ROLE';

 -- Deactivation and reactivation must not revive old staff sessions.
 UPDATE novamart_admin.members SET active=false WHERE user_id=staff;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_session() IS NOT NULL OR public.customer_session_allowed() THEN RAISE EXCEPTION 'FAIL: inactive staff access'; END IF;
 EXECUTE 'RESET ROLE';
 UPDATE novamart_admin.members SET active=true WHERE user_id=staff;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_record_signin() OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: reactivated old session'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key3)::text,true);
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: sign in after reactivation'; END IF;
 EXECUTE 'RESET ROLE';

 -- Permission change also requires a new session, with the new role only.
 UPDATE novamart_admin.members SET role='analyst' WHERE user_id=staff;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_record_signin() OR public.admin_session() IS NOT NULL THEN RAISE EXCEPTION 'FAIL: previously issued role grant survived'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key4)::text,true);
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: new role login'; END IF;
 IF public.admin_session()->>'role' IS DISTINCT FROM 'analyst' OR public.admin_has_permission('orders.manage')
 THEN RAISE EXCEPTION 'FAIL: new role permission mismatch'; END IF;
 EXECUTE 'RESET ROLE';
 UPDATE novamart_admin.members SET role='super_admin' WHERE user_id=staff;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.admin_record_signin() OR public.admin_has_permission('orders.manage') THEN RAISE EXCEPTION 'FAIL: role escalation using prior grant'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',key5)::text,true);
 IF NOT public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: fresh super admin login'; END IF;
 IF NOT public.admin_end_session() THEN RAISE EXCEPTION 'FAIL: logout'; END IF;
 IF public.admin_record_signin() THEN RAISE EXCEPTION 'FAIL: re-admission'; END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT count(*) FROM novamart_admin.staff_sessions WHERE session_id=ANY(ARRAY[key1,key2,key3,key4,key5]) AND revoked_at IS NOT NULL)<>5
 THEN RAISE EXCEPTION 'FAIL: revoked session records not retained'; END IF;
END;$test$;
ROLLBACK;
SELECT 'PASS - Phase 9.1 database permissions, RLS, staff session expiry, membership revocation and fresh sign-in; fixtures rolled back' AS result;
