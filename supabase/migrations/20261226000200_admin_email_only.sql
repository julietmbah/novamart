-- Phase 10.1: optional switch to password + email verification (not Supabase AAL2).
-- The existing password/TOTP flow is retained until the trusted rollout switch.
-- No customer, order, catalogue, stock or payment changes.
BEGIN;
ALTER TABLE novamart_admin.email_otp_policy
  ADD COLUMN email_only boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT email_only_requires_otp CHECK (NOT email_only OR enabled);

CREATE FUNCTION novamart_admin.password_verified() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT auth.uid() IS NOT NULL
    AND novamart_admin.session_key() IS NOT NULL
    AND coalesce(auth.jwt()->>'aal','') IN ('aal1','aal2')
    AND coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"}]'::jsonb;
$fn$;

CREATE FUNCTION novamart_admin.email_only_mode() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT coalesce((SELECT email_only AND enabled FROM novamart_admin.email_otp_policy WHERE singleton),false);
$fn$;

CREATE OR REPLACE FUNCTION public.admin_has_permission(p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT (CASE WHEN novamart_admin.email_only_mode()
    THEN novamart_admin.password_verified() ELSE novamart_admin.mfa_verified() END)
    AND novamart_admin.session_active()
    AND novamart_admin.email_otp_granted()
    AND novamart_admin.staff_permission(p_permission);
$fn$;

CREATE OR REPLACE FUNCTION public.admin_email_otp_status() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE email_only boolean:=novamart_admin.email_only_mode();
BEGIN
  IF NOT public.admin_mfa_eligible() OR
    NOT (CASE WHEN email_only THEN novamart_admin.password_verified() ELSE novamart_admin.mfa_verified() END)
  THEN RETURN 'denied'; END IF;
  IF public.admin_has_permission('dashboard.read') THEN RETURN 'verified'; END IF;
  IF NOT novamart_admin.email_otp_required() THEN RETURN 'disabled'; END IF;
  IF EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=novamart_admin.session_key()) OR
     NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=novamart_admin.session_key() AND user_id=auth.uid())
  THEN RETURN CASE WHEN email_only THEN 'email_restart' ELSE 'restart' END; END IF;
  RETURN CASE WHEN email_only THEN 'email_required' ELSE 'required' END;
END;$fn$;

-- admin_record_signin still requires password+TOTP and cannot create grants
-- whenever email verification is required. Only consuming a valid code can
-- create a new grant, even when the provider token is AAL1.
CREATE OR REPLACE FUNCTION public.admin_email_otp_verify(p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p novamart_admin.email_otp_policy%ROWTYPE; c novamart_admin.email_otp_challenges%ROWTYPE;
  k uuid:=novamart_admin.session_key(); u uuid:=auth.uid();
  address text; t timestamptz:=clock_timestamp();
BEGIN
  IF k IS NULL OR u IS NULL OR p_code IS NULL OR p_code !~ '^[0-9]{6}$'
  THEN RETURN 'denied'; END IF;
  SELECT * INTO p FROM novamart_admin.email_otp_policy WHERE singleton FOR SHARE;
  IF NOT FOUND OR NOT p.enabled THEN RETURN 'disabled'; END IF;
  IF NOT (CASE WHEN p.email_only THEN novamart_admin.password_verified() ELSE novamart_admin.mfa_verified() END)
    THEN RETURN 'denied'; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=u AND active FOR UPDATE;
  IF NOT FOUND OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN 'denied'; END IF;
  IF EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=k) THEN RETURN 'restart'; END IF;
  SELECT au.email INTO address FROM auth.users au JOIN auth.sessions s ON s.user_id=au.id AND s.id=k
    WHERE au.id=u AND au.email_confirmed_at IS NOT NULL;
  IF address IS NULL THEN RETURN 'restart'; END IF;
  SELECT * INTO c FROM novamart_admin.email_otp_challenges WHERE actor_id=u FOR UPDATE;
  t:=clock_timestamp();
  IF NOT FOUND OR c.session_id<>k OR c.email_address<>address OR c.expires_at<=t OR c.used_at IS NOT NULL OR c.digest IS NULL
    THEN RETURN 'expired'; END IF;
  IF c.attempts>=5 THEN RETURN 'limited'; END IF;
  IF c.digest<>extensions.hmac(convert_to(u::text||':'||k::text||':'||p_code,'UTF8'),p.digest_key,'sha256') THEN
    UPDATE novamart_admin.email_otp_challenges SET attempts=attempts+1 WHERE actor_id=u;
    RETURN CASE WHEN c.attempts+1>=5 THEN 'limited' ELSE 'invalid' END;
  END IF;
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id,email_verified_at,email_verified_address)
    VALUES(k,u,t,address) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'restart'; END IF;
  UPDATE novamart_admin.email_otp_challenges SET used_at=t,digest=NULL WHERE actor_id=u;
  INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(u,'admin_email_otp_verified'),(u,'admin_signin');
  RETURN 'verified';
END;$fn$;

REVOKE ALL ON FUNCTION novamart_admin.password_verified(),novamart_admin.email_only_mode()
  FROM PUBLIC,anon,authenticated,service_role;
-- Explicitly preserve the public function's authenticated-only execution.
REVOKE ALL ON FUNCTION public.admin_email_otp_verify(text),public.admin_email_otp_status(),public.admin_has_permission(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_email_otp_verify(text),public.admin_email_otp_status(),public.admin_has_permission(text) TO authenticated;
COMMIT;
