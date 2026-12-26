-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Phase 7.4.7: alternate B for the existing inventory concurrency fixture.
-- DEVELOPMENT ONLY. Use 01-setup.sql, then run 02-session-a.sql and this B
-- concurrently in independent SQL connections. Run 04-verify.sql then 05-cleanup.sql.
-- Do not run the original 03-session-b.sql at the same time.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='35s';
SET LOCAL application_name='nm-concurrency-582-B';
DO $test$
DECLARE
  pid uuid;
  actor uuid;
  token text;
  denied boolean:=false;
BEGIN
  SELECT id INTO STRICT pid FROM public.products
    WHERE slug='nm-concurrency-lamp-582-f6a7e2'
      AND sku LIKE 'NM-CONCURRENCY-582-%'
      AND name='Concurrency Test Lamp 582'
      AND description='Temporary isolated concurrency test fixture'
      AND status='active' AND NOT has_variants AND stock_quantity=4;
  SELECT m.user_id INTO actor FROM novamart_admin.members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.active AND m.role IN ('super_admin','store_admin','product_manager') AND u.email_confirmed_at IS NOT NULL LIMIT 1;
  IF actor IS NULL THEN RAISE EXCEPTION 'Requires a verified product administrator.'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',gen_random_uuid())::text,true);
  PERFORM public.admin_record_signin();
  token:=public.admin_get_product_inventory(pid)->>'version';
  -- A has locked the product and placed a hold for 3, but has not committed yet.
  -- The version is still valid: placing a hold does not edit the product.
  -- B must block, then see the committed hold and reject a stock reduction to 2.
  BEGIN
    PERFORM public.admin_save_product_pricing(pid,token,100000,NULL,2,3);
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM='ADMIN_INVENTORY_HELD' THEN denied:=true; ELSE RAISE; END IF;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: inventory admin reduced reserved stock'; END IF;
  EXECUTE 'RESET ROLE';
  IF EXISTS(SELECT 1 FROM novamart_admin.audit_log WHERE actor_id=actor AND event='product_pricing_updated:'||pid)
    THEN RAISE EXCEPTION 'FAIL: rejected stock write produced audit event'; END IF;
END;
$test$;
ROLLBACK;
SELECT 'PASS - administrator rejected with ADMIN_INVENTORY_HELD after checkout lock release' AS result;
