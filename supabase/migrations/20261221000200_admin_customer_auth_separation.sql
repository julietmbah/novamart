-- Phase 7.4.7.1: fail-closed account separation without deleting existing records.
BEGIN;
CREATE TABLE novamart_admin.staff_sessions (
  session_id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signed_in_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX staff_sessions_actor_idx ON novamart_admin.staff_sessions(actor_id);
ALTER TABLE novamart_admin.staff_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON novamart_admin.staff_sessions FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION novamart_admin.session_key() RETURNS uuid
LANGUAGE sql STABLE SET search_path='' AS $fn$
  SELECT CASE WHEN v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN v::uuid ELSE NULL END
  FROM (SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id' AS v) s;
$fn$;
CREATE FUNCTION novamart_admin.is_staff(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT EXISTS (SELECT 1 FROM novamart_admin.members WHERE user_id=p_user);
$fn$;

CREATE OR REPLACE FUNCTION novamart_admin.staff_permission(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM novamart_admin.members m
    JOIN auth.users u ON u.id=m.user_id
    JOIN novamart_admin.role_permissions p ON p.role=m.role
    WHERE m.user_id=auth.uid() AND m.active AND u.email_confirmed_at IS NOT NULL
      AND p_permission IS NOT NULL AND p_permission<>''
      AND (m.role='super_admin' OR NOT EXISTS (
        SELECT 1 FROM novamart_admin.role_permissions bad
        WHERE bad.role=m.role AND bad.permission='*'))
      AND (p.permission=p_permission OR (m.role='super_admin' AND p.permission='*'))
  );
$fn$;

CREATE FUNCTION novamart_admin.session_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT EXISTS (SELECT 1 FROM novamart_admin.staff_sessions
    WHERE session_id=novamart_admin.session_key() AND actor_id=auth.uid() AND revoked_at IS NULL);
$fn$;
CREATE OR REPLACE FUNCTION public.admin_has_permission(p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT novamart_admin.session_active() AND novamart_admin.staff_permission(p_permission);
$fn$;
CREATE OR REPLACE FUNCTION public.admin_session() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT jsonb_build_object('role',m.role,'permissions',coalesce(
    (SELECT jsonb_agg(p.permission ORDER BY p.permission) FROM novamart_admin.role_permissions p WHERE p.role=m.role),'[]'::jsonb))
  FROM novamart_admin.members m WHERE m.user_id=auth.uid()
    AND public.admin_has_permission('dashboard.read');
$fn$;

-- The signed Auth session ID, not browser-supplied role metadata, identifies a grant.
-- Register exactly once per session; the audit and grant are atomic.
CREATE OR REPLACE FUNCTION public.admin_record_signin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k uuid := novamart_admin.session_key();
BEGIN
  IF k IS NULL OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN false; END IF;
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id) VALUES(k,auth.uid()) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'admin_signin');
    RETURN true;
  END IF;
  RETURN novamart_admin.session_active();
END;$fn$;
CREATE FUNCTION public.admin_end_session() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF auth.uid() IS NULL OR novamart_admin.session_key() IS NULL THEN RETURN false; END IF;
  UPDATE novamart_admin.staff_sessions SET revoked_at=now()
    WHERE session_id=novamart_admin.session_key() AND actor_id=auth.uid() AND revoked_at IS NULL;
  RETURN true;
END;$fn$;
CREATE FUNCTION public.admin_revoke_my_sessions() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  UPDATE novamart_admin.staff_sessions SET revoked_at=now() WHERE actor_id=auth.uid() AND revoked_at IS NULL;
  RETURN true;
END;$fn$;

-- Inactive administrators are staff too. Never treat a disabled membership as a customer.
CREATE FUNCTION public.customer_session_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL)
     AND NOT novamart_admin.is_staff(auth.uid());
$fn$;
REVOKE ALL ON FUNCTION novamart_admin.session_key(),novamart_admin.is_staff(uuid),
  novamart_admin.staff_permission(text),novamart_admin.session_active() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_end_session(),public.admin_revoke_my_sessions(),public.customer_session_allowed()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_end_session(),public.admin_revoke_my_sessions(),public.customer_session_allowed() TO authenticated;

CREATE POLICY customer_account_only ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.customer_session_allowed())) WITH CHECK ((SELECT public.customer_session_allowed()));

CREATE POLICY customer_account_only ON public.customer_shopping AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.customer_session_allowed())) WITH CHECK ((SELECT public.customer_session_allowed()));

CREATE POLICY customer_account_only ON public.customer_addresses AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.customer_session_allowed())) WITH CHECK ((SELECT public.customer_session_allowed()));

CREATE POLICY customer_account_only ON public.orders AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.customer_session_allowed())) WITH CHECK ((SELECT public.customer_session_allowed()));

CREATE POLICY customer_account_only ON public.order_items AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.customer_session_allowed())) WITH CHECK ((SELECT public.customer_session_allowed()));

CREATE OR REPLACE FUNCTION public.mutate_customer_shopping(p_user uuid, p_action jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
  s public.customer_shopping%ROWTYPE;
  op text := p_action->>'kind';
  incoming jsonb;
  line jsonb;
  pid uuid;
  vid uuid;
  qty integer;
  old_qty integer;
  desired integer;
  available_stock integer;
  idx integer;
  merge_token uuid;
  was_adjusted boolean := false;
  saved boolean;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
  IF uid IS NULL OR uid IS DISTINCT FROM p_user OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id=uid AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_action) IS DISTINCT FROM 'object' OR octet_length(p_action::text)>20000 OR op IS NULL OR op NOT IN ('add','quantity','remove','merge','wishlist') THEN
    RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.customer_shopping(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
  SELECT * INTO s FROM public.customer_shopping WHERE user_id=uid FOR UPDATE;
  IF op='wishlist' THEN
    pid := (p_action->>'productId')::uuid;
    IF pid IS NULL OR jsonb_typeof(p_action->'saved') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid wishlist action' USING ERRCODE='22023'; END IF;
    saved := (p_action->>'saved')::boolean;
    IF saved AND NOT s.wishlist @> jsonb_build_array(pid) THEN
      IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=pid AND status='active') THEN RAISE EXCEPTION 'Product unavailable' USING ERRCODE='P0001'; END IF;
      IF jsonb_array_length(s.wishlist)>=100 THEN RAISE EXCEPTION 'Wishlist limit reached (100 items)' USING ERRCODE='P0001'; END IF;
      s.wishlist := s.wishlist || jsonb_build_array(pid);
    ELSIF NOT saved THEN
      s.wishlist := s.wishlist - pid::text;
    END IF;
  ELSE
    IF op='merge' THEN
      merge_token := (p_action->>'mergeId')::uuid;
      incoming := p_action->'items';
      IF merge_token IS NULL OR jsonb_typeof(incoming) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid merge' USING ERRCODE='22023'; END IF;
      IF jsonb_array_length(incoming)>50 THEN RAISE EXCEPTION 'Invalid merge size' USING ERRCODE='22023'; END IF;
      INSERT INTO public.customer_cart_merges(user_id,merge_id) VALUES(uid,merge_token) ON CONFLICT(merge_id) DO NOTHING;
      IF NOT FOUND THEN
        SELECT m.adjusted INTO was_adjusted FROM public.customer_cart_merges m WHERE m.user_id=uid AND m.merge_id=merge_token;
        IF NOT FOUND THEN RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',true,'alreadyMerged',true); END IF;
        RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',was_adjusted);
      END IF;
      was_adjusted := false;
      IF (SELECT count(*) FROM jsonb_array_elements(incoming) e) <> (SELECT count(DISTINCT ((e->>'productId')::uuid,(e->>'variantId')::uuid)) FROM jsonb_array_elements(incoming) e) THEN RAISE EXCEPTION 'Duplicate merge items' USING ERRCODE='22023'; END IF;
    ELSE
      incoming := jsonb_build_array(p_action->'item');
    END IF;
    FOR line IN SELECT value FROM jsonb_array_elements(incoming) LOOP
      IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR NOT (line ? 'variantId') OR jsonb_typeof(line->'quantity') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid cart item' USING ERRCODE='22023'; END IF;
      pid := (line->>'productId')::uuid;
      vid := (line->>'variantId')::uuid;
      qty := (line->>'quantity')::integer;
      IF pid IS NULL OR qty IS NULL OR qty NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023'; END IF;
      idx := NULL; old_qty := 0;
      SELECT (e.ordinality-1)::integer,(e.value->>'quantity')::integer INTO idx,old_qty
      FROM jsonb_array_elements(s.items) WITH ORDINALITY e WHERE (e.value->>'productId')::uuid=pid AND (e.value->>'variantId')::uuid IS NOT DISTINCT FROM vid;
      old_qty := coalesce(old_qty,0);
      IF op IN ('quantity','remove') THEN
        IF idx IS NULL OR old_qty IS DISTINCT FROM qty THEN RAISE EXCEPTION 'Your cart changed. Refresh and try again.' USING ERRCODE='P0001'; END IF;
      END IF;
      IF op='remove' THEN s.items := s.items - idx; CONTINUE; END IF;
      IF op='quantity' THEN
        desired := (p_action->>'quantity')::integer;
        IF desired IS NULL OR desired NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023'; END IF;
      ELSE desired := old_qty+qty; END IF;
      IF desired>old_qty THEN
        SELECT CASE WHEN p.has_variants THEN v.stock_quantity ELSE p.stock_quantity END INTO available_stock
        FROM public.products p LEFT JOIN public.product_variants v ON v.id=vid AND v.product_id=p.id AND v.is_active
        WHERE p.id=pid AND p.status='active' AND ((p.has_variants AND v.id IS NOT NULL) OR (NOT p.has_variants AND vid IS NULL));
        available_stock := coalesce(available_stock,0);
        IF op='merge' THEN
          IF idx IS NULL AND jsonb_array_length(s.items)>=50 THEN was_adjusted := true; CONTINUE; END IF;
          IF desired>least(99,available_stock) THEN was_adjusted := true; END IF;
          desired := greatest(old_qty,least(desired,99,available_stock));
          IF desired=old_qty THEN CONTINUE; END IF;
        ELSE
          IF desired>99 THEN RAISE EXCEPTION 'The maximum quantity per item is 99.' USING ERRCODE='P0001'; END IF;
          IF desired>available_stock THEN RAISE EXCEPTION 'Not enough stock for this selection.' USING ERRCODE='P0001'; END IF;
          IF idx IS NULL AND jsonb_array_length(s.items)>=50 THEN RAISE EXCEPTION 'Your cart is full. Remove an item first.' USING ERRCODE='P0001'; END IF;
        END IF;
      END IF;
      line := jsonb_build_object('productId',pid,'variantId',vid,'quantity',desired);
      IF idx IS NULL THEN s.items := s.items || jsonb_build_array(line); ELSE s.items := jsonb_set(s.items,ARRAY[idx::text],line); END IF;
    END LOOP;
    IF op='merge' THEN UPDATE public.customer_cart_merges SET adjusted=was_adjusted WHERE merge_id=merge_token; END IF;
  END IF;
  UPDATE public.customer_shopping SET items=s.items,wishlist=s.wishlist,revision=revision+1,updated_at=now() WHERE user_id=uid RETURNING revision INTO s.revision;
  RETURN jsonb_build_object('items',s.items,'wishlist',s.wishlist,'revision',s.revision,'adjusted',was_adjusted);
END;
$$;

CREATE OR REPLACE FUNCTION public.mutate_customer_address(p_user uuid,p_action jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user uuid := auth.uid();
  v_kind text := p_action->>'kind';
  v_id uuid;
  v_default boolean;
  v_label text := btrim(p_action->>'label');
  v_phone text := btrim(p_action->>'phone');
  v_state text := p_action->>'state';
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
  IF v_user IS NULL OR v_user IS DISTINCT FROM p_user OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_user AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='42501';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('novamart-address:'||v_user::text,0));
  IF v_kind IS NULL OR v_kind NOT IN ('add','edit','delete','default') THEN RAISE EXCEPTION 'Choose a valid address action.'; END IF;
  IF v_kind <> 'add' THEN
    v_id := (p_action->>'id')::uuid;
    SELECT is_default INTO v_default FROM public.customer_addresses WHERE id=v_id AND user_id=v_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'This address is no longer available.'; END IF;
  END IF;
  IF v_kind IN ('add','edit') THEN
    IF v_label IS NULL OR length(v_label) NOT BETWEEN 1 AND 50 OR v_phone IS NULL OR v_phone !~ '^\+?[0-9 ()-]+$' OR length(regexp_replace(v_phone,'[^0-9]','','g')) NOT BETWEEN 10 AND 15 OR v_state IS NULL OR v_state NOT IN ('Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara') THEN RAISE EXCEPTION 'Check your address details.'; END IF;
    IF v_kind='add' THEN
      -- Identical retries are harmless, including when a response was lost.
      IF EXISTS(SELECT 1 FROM public.customer_addresses WHERE user_id=v_user AND label=v_label AND recipient_name=btrim(p_action->>'name') AND phone=v_phone AND address_line1=btrim(p_action->>'address1') AND address_line2 IS NOT DISTINCT FROM nullif(btrim(p_action->>'address2'),'') AND city=btrim(p_action->>'city') AND state=v_state AND postal_code IS NOT DISTINCT FROM nullif(btrim(p_action->>'postal'),'')) THEN RETURN; END IF;
      IF (SELECT count(*) FROM public.customer_addresses WHERE user_id=v_user)>=20 THEN RAISE EXCEPTION 'You can save up to 20 addresses.'; END IF;
      INSERT INTO public.customer_addresses(user_id,label,recipient_name,phone,address_line1,address_line2,city,state,postal_code,is_default)
      VALUES(v_user,v_label,btrim(p_action->>'name'),v_phone,btrim(p_action->>'address1'),nullif(btrim(p_action->>'address2'),''),btrim(p_action->>'city'),v_state,nullif(btrim(p_action->>'postal'),''),NOT EXISTS(SELECT 1 FROM public.customer_addresses WHERE user_id=v_user AND is_default));
    ELSE
      UPDATE public.customer_addresses SET label=v_label,recipient_name=btrim(p_action->>'name'),phone=v_phone,address_line1=btrim(p_action->>'address1'),address_line2=nullif(btrim(p_action->>'address2'),''),city=btrim(p_action->>'city'),state=v_state,postal_code=nullif(btrim(p_action->>'postal'),'') WHERE id=v_id AND user_id=v_user;
    END IF;
  ELSIF v_kind='delete' THEN
    DELETE FROM public.customer_addresses WHERE id=v_id AND user_id=v_user;
    IF v_default THEN UPDATE public.customer_addresses SET is_default=true WHERE id=(SELECT id FROM public.customer_addresses WHERE user_id=v_user ORDER BY created_at,id LIMIT 1) AND user_id=v_user; END IF;
  ELSE
    UPDATE public.customer_addresses SET is_default=false WHERE user_id=v_user AND is_default AND id<>v_id;
    UPDATE public.customer_addresses SET is_default=true WHERE id=v_id AND user_id=v_user;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_customer_orders(p_search text,p_status text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); result jsonb;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_search IS NULL OR length(p_search)>100 OR p_status IS NULL OR p_status NOT IN
 ('all','unpaid','confirmed','processing','shipped','delivered','cancelled','expired','refunded','partially_refunded','review_required')
 OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'INVALID_ORDER_FILTERS' USING ERRCODE='22023';
 END IF;
 WITH matching AS (
   SELECT o.id,o.order_reference,o.created_at,o.total_kobo,private.customer_order_state(o.status,o.payment_status) AS state
   FROM public.orders o
   WHERE o.user_id=owner_id
     AND (p_status='all' OR private.customer_order_state(o.status,o.payment_status)=p_status)
     AND (btrim(p_search)='' OR strpos(lower(o.order_reference),lower(btrim(p_search)))>0 OR EXISTS(
       SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND strpos(lower(i.product_name),lower(btrim(p_search)))>0))
 ), page_rows AS (
   SELECT * FROM matching ORDER BY created_at DESC,id DESC LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
 ), cards AS (
   SELECT r.created_at,r.id,jsonb_build_object(
     'orderNumber',r.order_reference,'createdAt',r.created_at,'status',r.state,'totalKobo',r.total_kobo,
     'testMode',EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=r.id AND p.environment='test')
       AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=r.id AND p.environment<>'test'),
     'itemCount',(SELECT coalesce(sum(i.quantity),0) FROM public.order_items i WHERE i.order_id=r.id),
     'preview',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',i.product_name,'quantity',i.quantity) ORDER BY i.created_at,i.id),'[]'::jsonb)
       FROM (SELECT * FROM public.order_items i WHERE i.order_id=r.id ORDER BY i.created_at,i.id LIMIT 2) i)
   ) AS payload FROM page_rows r
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matching),
    'orders',coalesce((SELECT jsonb_agg(payload ORDER BY created_at DESC,id DESC) FROM cards),'[]'::jsonb)) INTO result;
 RETURN result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_customer_order_detail(p_reference text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); o public.orders%ROWTYPE; result jsonb; receipt_value jsonb; test_mode boolean;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_reference IS NULL OR p_reference !~ '^NM-[A-F0-9]{32}$' THEN RETURN NULL; END IF;
 SELECT * INTO o FROM public.orders WHERE user_id=owner_id AND order_reference=p_reference;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment='test')
   AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.environment<>'test') INTO test_mode;
 IF test_mode THEN
   SELECT r.payload INTO receipt_value FROM public.payments p
   CROSS JOIN LATERAL (SELECT private.checkout_test_receipt_payload(o.id,p.provider_reference) AS payload) r
   WHERE p.order_id=o.id AND p.environment='test' AND p.status='success' AND r.payload IS NOT NULL
   ORDER BY p.created_at DESC,p.id DESC LIMIT 1;
 END IF;
 SELECT jsonb_build_object(
   'orderNumber',o.order_reference,'createdAt',o.created_at,'paidAt',o.paid_at,
   'status',private.customer_order_state(o.status,o.payment_status),'testMode',test_mode,
   'recipientName',o.recipient_name,'deliveryAddress',concat_ws(', ',o.address_line1,nullif(o.address_line2,''),o.city,o.state,nullif(o.postal_code,''),'Nigeria'),
   'shippingMethod',o.shipping_method_name,'subtotalKobo',o.subtotal_kobo,'shippingKobo',o.shipping_kobo,'totalKobo',o.total_kobo,
   'receipt',receipt_value,'items',coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'productId',i.product_id,'variantId',i.variant_id,'name',i.product_name,'options',i.variant_options,
      'quantity',i.quantity,'unitPriceKobo',i.unit_price_kobo,'lineTotalKobo',i.line_total_kobo) ORDER BY i.created_at,i.id),'[]'::jsonb))
 INTO result FROM public.order_items i WHERE i.order_id=o.id;
 RETURN result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.list_customer_test_payments(p_search text,p_status text,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE owner_id uuid:=auth.uid(); result jsonb;
BEGIN
  IF NOT public.customer_session_allowed() THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
  IF owner_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id=owner_id AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE='42501'; END IF;
  IF p_search IS NULL OR length(p_search)>150 OR p_status IS NULL OR p_status NOT IN
     ('all','incomplete','success','failed','abandoned','review_required','refunded','partially_refunded')
     OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 20
  THEN RAISE EXCEPTION 'INVALID_PAYMENT_FILTERS' USING ERRCODE='22023'; END IF;

  WITH own_rows AS (
    SELECT p.id,p.order_id,o.order_reference,p.provider_reference,p.created_at,p.verified_at,p.amount_kobo,
      CASE
        WHEN p.status IN ('refunded','partially_refunded') THEN p.status
        WHEN p.status='review_required' OR (p.status='success' AND (
          o.payment_status<>'paid' OR o.status NOT IN ('confirmed','processing','shipped','delivered')
          OR NOT o.inventory_managed OR o.inventory_finalized_at IS NULL OR o.paid_at IS NULL
          OR p.verified_at IS NULL OR p.provider_transaction_id IS NULL OR p.amount_kobo<>o.total_kobo
        )) THEN 'review_required'
        WHEN p.status='success' THEN 'success'
        WHEN p.status IN ('failed','abandoned') THEN p.status
        ELSE 'incomplete'
      END AS state
    FROM public.payments p JOIN public.orders o ON o.id=p.order_id
    WHERE o.user_id=owner_id AND p.environment='test' AND p.currency='NGN' AND o.currency='NGN'
  ), matching AS (
    SELECT * FROM own_rows r
    WHERE (p_status='all' OR r.state=p_status)
      AND (btrim(p_search)='' OR strpos(lower(r.order_reference),lower(btrim(p_search)))>0
        OR strpos(lower(r.provider_reference),lower(btrim(p_search)))>0)
  ), page_rows AS (
    SELECT * FROM matching ORDER BY created_at DESC,id DESC LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
  ), cards AS (
    SELECT r.created_at,r.id,jsonb_build_object(
      'orderNumber',r.order_reference,'reference',r.provider_reference,'attemptedAt',r.created_at,
      'verifiedAt',r.verified_at,'amountKobo',r.amount_kobo,'currency','NGN','testMode',true,'status',r.state,
      'receiptAvailable',CASE WHEN r.state='success' AND r.provider_reference ~ '^NMTEST-[a-f0-9]{32}$'
        THEN private.checkout_test_receipt_payload(r.order_id,r.provider_reference) IS NOT NULL ELSE false END
    ) AS payload FROM page_rows r
  )
  SELECT jsonb_build_object(
    'total',(SELECT count(*) FROM matching),
    'summary',(SELECT jsonb_build_object('attempts',count(*),'confirmed',count(*) FILTER (WHERE state='success'),
      'review',count(*) FILTER (WHERE state='review_required')) FROM own_rows),
    'payments',coalesce((SELECT jsonb_agg(payload ORDER BY created_at DESC,id DESC) FROM cards),'[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$fn$;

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
  IF novamart_admin.is_staff(p_user) THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.begin_checkout_test_payment(p_user uuid,p_key uuid,p_order text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE o public.orders%ROWTYPE; t public.payments%ROWTYPE;
  cart public.customer_shopping%ROWTYPE; cart_rev bigint; expected_cart jsonb; actual_cart jsonb;
  hold_until timestamptz;
BEGIN
  IF novamart_admin.is_staff(p_user) THEN RAISE EXCEPTION 'CUSTOMER_ACCOUNT_REQUIRED' USING ERRCODE='42501'; END IF;
  SELECT * INTO o FROM public.orders WHERE checkout_key=p_key AND order_reference=p_order AND user_id IS NOT DISTINCT FROM p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF o.status<>'pending_payment' OR o.payment_status<>'unpaid' THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'INVENTORY_RETRY' USING ERRCODE='P0001'; END IF;
  -- Serialize the first attempt using the order row lock. Never create another attempt automatically.
  SELECT * INTO t FROM public.payments WHERE order_id=o.id ORDER BY created_at DESC,id LIMIT 1;
  IF FOUND THEN
    IF t.environment<>'test' OR t.status NOT IN ('pending','initialized') THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE='P0001'; END IF;
    IF NOT o.inventory_managed OR NOT EXISTS (SELECT 1 FROM public.order_items i JOIN public.inventory_reservations r ON r.order_item_id=i.id WHERE i.order_id=o.id)
      OR EXISTS (SELECT 1 FROM public.order_items i LEFT JOIN public.inventory_reservations r ON r.order_item_id=i.id WHERE i.order_id=o.id AND (r.id IS NULL OR r.status<>'held' OR r.expires_at<=clock_timestamp())) THEN
      RAISE EXCEPTION 'RESERVATION_EXPIRED' USING ERRCODE='P0001';
    END IF;
    RETURN jsonb_build_object('created',false,'reference',t.provider_reference,'url',t.authorization_url,'status',t.status);
  END IF;
  -- Lock account cart before product rows, in the same order as order creation.
  IF p_user IS NOT NULL THEN
    SELECT * INTO cart FROM public.customer_shopping WHERE user_id=p_user FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',i.product_id,'variantId',i.variant_id,'quantity',i.quantity) ORDER BY i.product_id,i.variant_id),'[]'::jsonb) INTO expected_cart FROM public.order_items i WHERE i.order_id=o.id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('productId',x."productId",'variantId',x."variantId",'quantity',x.quantity) ORDER BY x."productId",x."variantId"),'[]'::jsonb) INTO actual_cart FROM jsonb_to_recordset(cart.items) AS x("productId" uuid,"variantId" uuid,quantity integer);
    IF expected_cart IS DISTINCT FROM actual_cart THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
    cart_rev:=cart.revision;
  END IF;
  PERFORM private.lock_checkout_inventory(o.id);
  IF NOT EXISTS (SELECT 1 FROM public.shipping_methods s WHERE s.id=o.shipping_method_id AND s.is_active AND s.fee_kobo=o.shipping_kobo AND s.currency=o.currency AND (s.destination_state IS NULL OR lower(btrim(s.destination_state))=lower(o.state) OR (o.state='FCT' AND lower(btrim(s.destination_state)) IN ('abuja','federal capital territory','fct abuja','abuja fct')))) THEN RAISE EXCEPTION 'DELIVERY_CHANGED' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id) OR EXISTS(
    SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id LEFT JOIN public.product_variants v ON v.id=i.variant_id AND v.product_id=p.id
    WHERE i.order_id=o.id AND (p.status<>'active' OR p.currency<>o.currency OR (i.variant_id IS NULL AND (p.has_variants OR p.price<>i.unit_price_kobo OR p.stock_quantity<i.quantity)) OR (i.variant_id IS NOT NULL AND (NOT p.has_variants OR v.id IS NULL OR NOT v.is_active OR v.price<>i.unit_price_kobo OR v.stock_quantity<i.quantity)))
  ) THEN RAISE EXCEPTION 'CART_CHANGED' USING ERRCODE='P0001'; END IF;
  IF NOT private.checkout_inventory_fits(o.id) THEN RAISE EXCEPTION 'STOCK_UNAVAILABLE' USING ERRCODE='P0001'; END IF;
  hold_until:=clock_timestamp()+interval '15 minutes';
  INSERT INTO public.inventory_reservations(order_item_id,quantity,status,expires_at)
    SELECT i.id,i.quantity,'held',hold_until FROM public.order_items i WHERE i.order_id=o.id;
  UPDATE public.orders SET inventory_managed=true,inventory_cart_revision=cart_rev WHERE id=o.id;
  INSERT INTO public.payments(order_id,provider_reference,amount_kobo,currency,environment,status)
  VALUES(o.id,'NMTEST-'||replace(gen_random_uuid()::text,'-',''),o.total_kobo,o.currency,'test','pending') RETURNING * INTO t;
  RETURN jsonb_build_object('created',true,'reference',t.provider_reference,'email',o.contact_email,'amount',t.amount_kobo,'currency',t.currency);
END;$fn$;

CREATE OR REPLACE FUNCTION public.get_checkout_test_receipt(p_user uuid,p_key uuid,p_reference text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT CASE WHEN r.payload IS NOT NULL
    THEN jsonb_build_object('receipt',r.payload,'userId',o.user_id,'attemptMatches',p_key IS NOT NULL AND o.checkout_key=p_key)
    ELSE NULL END
  FROM public.orders o
  JOIN public.payments p ON p.order_id=o.id AND p.provider_reference=p_reference
  CROSS JOIN LATERAL (SELECT private.checkout_test_receipt_payload(o.id,p_reference) AS payload) r
  WHERE NOT novamart_admin.is_staff(p_user) AND p_reference ~ '^NMTEST-[a-f0-9]{32}$'
    AND ((p_user IS NOT NULL AND o.user_id=p_user) OR
         (p_user IS NULL AND o.user_id IS NULL AND p_key IS NOT NULL AND o.checkout_key=p_key));
$fn$;

COMMIT;
