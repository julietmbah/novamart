BEGIN;
-- Preserve the read-only table grants from Phase 5.1. Only this RPC can change addresses.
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
REVOKE ALL ON FUNCTION public.mutate_customer_address(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_customer_address(uuid,jsonb) TO authenticated;
COMMIT;
