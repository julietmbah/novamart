-- After Phase 9.4.1: trusted SQL Editor fixtures simulate signed MFA claims.
-- Run in independent B immediately after A-admin or A-checkout begins.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='35s';
SET LOCAL application_name='nm-status-race-82-B';
DO $test$
DECLARE oid uuid; actor uuid; ctx jsonb; rejected boolean:=false;
  session_key constant uuid:='fa820001-0000-4000-8000-000000000002';
BEGIN
  SELECT id INTO STRICT oid FROM public.orders WHERE checkout_key='fa820001-0000-4000-8000-000000000001' AND user_id IS NULL AND contact_email='nm-status-race-82@example.invalid';
  SELECT actor_id INTO STRICT actor FROM novamart_admin.staff_sessions WHERE session_id=session_key;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2','amr','[{"method":"password"},{"method":"totp"}]'::jsonb,'session_id',session_key)::text,true);
  ctx:=public.admin_get_order_management(oid);
  IF ctx->'detail'->>'status'<>'pending_payment' OR ctx->'control'->>'nextStatus' IS DISTINCT FROM 'cancelled'
    THEN RAISE EXCEPTION 'INCONCLUSIVE: B did not see the pre-update snapshot'; END IF;
  BEGIN PERFORM public.admin_change_order_status(oid,'pending_payment',(ctx->'detail'->>'updatedAt')::timestamptz,'cancelled','duplicate_order');
  EXCEPTION WHEN serialization_failure THEN IF SQLERRM='ADMIN_ORDER_STALE' THEN rejected:=true; ELSE RAISE; END IF;
    WHEN invalid_parameter_value THEN IF SQLERRM='ADMIN_ORDER_TRANSITION_BLOCKED' THEN rejected:=true; ELSE RAISE; END IF;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: competing administrator cancellation succeeded'; END IF;
  EXECUTE 'RESET ROLE';
END;$test$;
ROLLBACK;
SELECT 'PASS - B cancellation rejected after the order lock was released' AS result;
