-- Read-only verification of Phase 5.1 database structure and base permissions.
DO $verify$
DECLARE t text; r regclass; role_name text; privilege_name text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_addresses','shipping_methods','orders','order_items','payments','inventory_reservations','payment_webhook_events'] LOOP
    r := to_regclass('public.' || t);
    IF r IS NULL THEN RAISE EXCEPTION 'Missing checkout table: %', t; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = r AND relrowsecurity) THEN RAISE EXCEPTION 'RLS disabled: %', t; END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(role_name,r,privilege_name) THEN RAISE EXCEPTION 'Unexpected % permission for % on %', privilege_name,role_name,t; END IF;
      END LOOP;
      IF has_table_privilege(role_name,r,'SELECT') IS DISTINCT FROM (t = 'shipping_methods' OR (role_name = 'authenticated' AND t IN ('customer_addresses','orders','order_items'))) THEN RAISE EXCEPTION 'Unexpected read permission for % on %',role_name,t; END IF;
    END LOOP;
    FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role',r,privilege_name) THEN RAISE EXCEPTION 'Missing server permission % on %',privilege_name,t; END IF;
    END LOOP;
  END LOOP;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('customer_addresses','shipping_methods','orders','order_items','payments','inventory_reservations','payment_webhook_events')) <> 4 THEN RAISE EXCEPTION 'Unexpected number of checkout policies'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='total_kobo' AND is_generated='ALWAYS') THEN RAISE EXCEPTION 'Missing generated order total'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='line_total_kobo' AND is_generated='ALWAYS') THEN RAISE EXCEPTION 'Missing generated item total'; END IF;
END;
$verify$;
SELECT 'PASS - Phase 5.1 checkout schema and base permission checks' AS result;
