-- Phase 10: additional email verification, initially disabled for coordinated rollout.
-- No changes to customer authentication or existing order/payment data.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
DO $guard$
BEGIN
  IF to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL OR
     to_regprocedure('extensions.gen_random_bytes(integer)') IS NULL THEN
    RAISE EXCEPTION 'pgcrypto is required in the extensions schema';
  END IF;
END;$guard$;

CREATE TABLE novamart_admin.email_otp_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  digest_key bytea NOT NULL CHECK(octet_length(digest_key)=32)
);
INSERT INTO novamart_admin.email_otp_policy(singleton,digest_key)
VALUES(true,extensions.gen_random_bytes(32));
CREATE TABLE novamart_admin.email_otp_challenges (
  actor_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL,
  email_address text NOT NULL,
  digest bytea,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  window_started timestamptz NOT NULL,
  sends integer NOT NULL CHECK(sends BETWEEN 1 AND 5),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  used_at timestamptz
);
ALTER TABLE novamart_admin.email_otp_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE novamart_admin.email_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON novamart_admin.email_otp_policy,novamart_admin.email_otp_challenges FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE novamart_admin.staff_sessions ADD COLUMN email_verified_at timestamptz,
  ADD COLUMN email_verified_address text;

CREATE FUNCTION novamart_admin.email_otp_required() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT coalesce((SELECT enabled FROM novamart_admin.email_otp_policy WHERE singleton),true);
$fn$;
CREATE FUNCTION novamart_admin.email_otp_granted() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT NOT novamart_admin.email_otp_required() OR EXISTS(
    SELECT 1 FROM novamart_admin.staff_sessions s
    JOIN auth.users u ON u.id=s.actor_id
    JOIN auth.sessions a ON a.id=s.session_id AND a.user_id=s.actor_id
    WHERE s.actor_id=auth.uid() AND s.session_id=novamart_admin.session_key()
      AND s.email_verified_at IS NOT NULL AND s.email_verified_address=u.email
  );
$fn$;

CREATE OR REPLACE FUNCTION public.admin_has_permission(p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT novamart_admin.mfa_verified() AND novamart_admin.session_active()
    AND novamart_admin.email_otp_granted() AND novamart_admin.staff_permission(p_permission);
$fn$;

CREATE FUNCTION public.admin_email_otp_status() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF NOT public.admin_mfa_eligible() OR NOT novamart_admin.mfa_verified() THEN RETURN 'denied'; END IF;
  IF public.admin_has_permission('dashboard.read') THEN RETURN 'verified'; END IF;
  IF NOT novamart_admin.email_otp_required() THEN RETURN 'disabled'; END IF;
  IF EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=novamart_admin.session_key()) OR
     NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=novamart_admin.session_key() AND user_id=auth.uid())
  THEN RETURN 'restart'; END IF;
  RETURN 'required';
END;$fn$;

-- Existing password+TOTP grant stays available only until the trusted rollout
-- switch is enabled. Once enabled, the email verification RPC alone grants access.
CREATE OR REPLACE FUNCTION public.admin_record_signin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k uuid:=novamart_admin.session_key(); required boolean;
BEGIN
  IF k IS NULL OR auth.uid() IS NULL OR NOT novamart_admin.mfa_verified() THEN RETURN false; END IF;
  SELECT enabled INTO required FROM novamart_admin.email_otp_policy WHERE singleton FOR SHARE;
  IF NOT FOUND OR required THEN RETURN public.admin_has_permission('dashboard.read'); END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=auth.uid() FOR SHARE;
  IF NOT FOUND OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN false; END IF;
  INSERT INTO novamart_admin.staff_sessions(session_id,actor_id) VALUES(k,auth.uid()) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO novamart_admin.audit_log(actor_id,event) VALUES(auth.uid(),'admin_signin');
    RETURN true;
  END IF;
  RETURN novamart_admin.session_active();
END;$fn$;

-- The Next.js server verifies signed password+TOTP claims and user identity
-- before calling this service-role-only function. No public issuance RPC.
-- Receiver is read from auth.users, not from form data.
CREATE FUNCTION public.admin_email_otp_issue(p_actor uuid,p_session uuid,p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p novamart_admin.email_otp_policy%ROWTYPE; c novamart_admin.email_otp_challenges%ROWTYPE;
  address text; t timestamptz:=clock_timestamp(); rounds integer:=1; window_at timestamptz:=t;
BEGIN
  IF p_actor IS NULL OR p_session IS NULL OR p_code IS NULL OR p_code !~ '^[0-9]{6}$' THEN RETURN jsonb_build_object('status','denied'); END IF;
  SELECT * INTO p FROM novamart_admin.email_otp_policy WHERE singleton FOR SHARE;
  IF NOT FOUND OR NOT p.enabled THEN RETURN jsonb_build_object('status','disabled'); END IF;
  -- Serialize sends and attempts for each staff member, even across sessions.
  PERFORM 1 FROM novamart_admin.members WHERE user_id=p_actor AND active FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
  SELECT u.email INTO address FROM auth.users u
    JOIN auth.sessions s ON s.user_id=u.id AND s.id=p_session
    WHERE u.id=p_actor AND u.email_confirmed_at IS NOT NULL;
  IF address IS NULL OR address='' OR EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=p_session)
    THEN RETURN jsonb_build_object('status','restart'); END IF;
  SELECT * INTO c FROM novamart_admin.email_otp_challenges WHERE actor_id=p_actor FOR UPDATE;
  IF FOUND THEN
    IF c.issued_at>t-interval '60 seconds' THEN RETURN jsonb_build_object('status','cooldown'); END IF;
    IF c.window_started>t-interval '1 hour' THEN
      IF c.sends>=5 THEN RETURN jsonb_build_object('status','limited'); END IF;
      rounds:=c.sends+1; window_at:=c.window_started;
    END IF;
  END IF;
  INSERT INTO novamart_admin.email_otp_challenges(actor_id,session_id,email_address,digest,issued_at,expires_at,window_started,sends,attempts,used_at)
    VALUES(p_actor,p_session,address,extensions.hmac(convert_to(p_actor::text||':'||p_session::text||':'||p_code,'UTF8'),p.digest_key,'sha256'),t,t+interval '10 minutes',window_at,rounds,0,NULL)
    ON CONFLICT(actor_id) DO UPDATE SET session_id=excluded.session_id,email_address=excluded.email_address,
      digest=excluded.digest,issued_at=excluded.issued_at,expires_at=excluded.expires_at,
      window_started=excluded.window_started,sends=excluded.sends,attempts=0,used_at=NULL;
  RETURN jsonb_build_object('status','issued','email',address);
END;$fn$;

-- Verification must be made by the same signed AAL2 user/session. The audited
-- administrator grant and consuming the code commit together.
CREATE FUNCTION public.admin_email_otp_verify(p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p novamart_admin.email_otp_policy%ROWTYPE; c novamart_admin.email_otp_challenges%ROWTYPE;
  k uuid:=novamart_admin.session_key(); u uuid:=auth.uid();
  address text; t timestamptz:=clock_timestamp();
BEGIN
  IF k IS NULL OR u IS NULL OR NOT novamart_admin.mfa_verified() OR p_code IS NULL OR p_code !~ '^[0-9]{6}$'
  THEN RETURN 'denied'; END IF;
  SELECT * INTO p FROM novamart_admin.email_otp_policy WHERE singleton FOR SHARE;
  IF NOT FOUND OR NOT p.enabled THEN RETURN 'disabled'; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=u AND active FOR UPDATE;
  IF NOT FOUND OR NOT novamart_admin.staff_permission('dashboard.read') THEN RETURN 'denied'; END IF;
  IF EXISTS(SELECT 1 FROM novamart_admin.staff_sessions WHERE session_id=k) THEN RETURN 'restart'; END IF;
  SELECT au.email INTO address FROM auth.users au JOIN auth.sessions s ON s.user_id=au.id AND s.id=k
    WHERE au.id=u AND au.email_confirmed_at IS NOT NULL;
  IF address IS NULL THEN RETURN 'restart'; END IF;
  SELECT * INTO c FROM novamart_admin.email_otp_challenges WHERE actor_id=u FOR UPDATE;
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

-- Preserve tombstones even when signing out before email verification;
-- invalidate the challenge without resetting the per-account send limit.
CREATE OR REPLACE FUNCTION public.admin_end_session() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k uuid:=novamart_admin.session_key(); u uuid:=auth.uid();
BEGIN
  IF u IS NULL OR k IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=u FOR UPDATE;
  IF FOUND THEN
    INSERT INTO novamart_admin.staff_sessions(session_id,actor_id,revoked_at) VALUES(k,u,clock_timestamp()) ON CONFLICT DO NOTHING;
    UPDATE novamart_admin.email_otp_challenges SET digest=NULL WHERE actor_id=u AND session_id=k;
  END IF;
  UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp() WHERE session_id=k AND actor_id=u AND revoked_at IS NULL;
  RETURN true;
END;$fn$;

CREATE OR REPLACE FUNCTION public.admin_revoke_my_sessions() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid();
BEGIN
  IF u IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM novamart_admin.members WHERE user_id=u FOR UPDATE;
  IF FOUND THEN
    INSERT INTO novamart_admin.staff_sessions(session_id,actor_id,revoked_at)
      SELECT session_id,u,clock_timestamp() FROM novamart_admin.email_otp_challenges WHERE actor_id=u ON CONFLICT DO NOTHING;
    UPDATE novamart_admin.email_otp_challenges SET digest=NULL WHERE actor_id=u;
  END IF;
  UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp() WHERE actor_id=u AND revoked_at IS NULL;
  RETURN true;
END;$fn$;

CREATE FUNCTION novamart_admin.invalidate_changed_email_otp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
  IF TG_OP='DELETE' THEN
    INSERT INTO novamart_admin.staff_sessions(session_id,actor_id,revoked_at)
      SELECT c.session_id,c.actor_id,clock_timestamp() FROM novamart_admin.email_otp_challenges c JOIN auth.users au ON au.id=c.actor_id WHERE c.actor_id=OLD.user_id ON CONFLICT DO NOTHING;
    UPDATE novamart_admin.email_otp_challenges SET digest=NULL WHERE actor_id=OLD.user_id;
    RETURN OLD;
  END IF;
  IF OLD.active IS DISTINCT FROM NEW.active OR OLD.role IS DISTINCT FROM NEW.role OR OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    INSERT INTO novamart_admin.staff_sessions(session_id,actor_id,revoked_at)
      SELECT session_id,actor_id,clock_timestamp() FROM novamart_admin.email_otp_challenges WHERE actor_id IN(OLD.user_id,NEW.user_id) ON CONFLICT DO NOTHING;
    UPDATE novamart_admin.email_otp_challenges SET digest=NULL WHERE actor_id IN(OLD.user_id,NEW.user_id);
  END IF;
  RETURN NEW;
END;$fn$;
CREATE TRIGGER invalidate_changed_email_otp AFTER UPDATE OF active,role,user_id OR DELETE ON novamart_admin.members
FOR EACH ROW EXECUTE FUNCTION novamart_admin.invalidate_changed_email_otp();

REVOKE ALL ON FUNCTION novamart_admin.email_otp_required(),novamart_admin.email_otp_granted(),novamart_admin.invalidate_changed_email_otp()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_email_otp_issue(uuid,uuid,text),public.admin_email_otp_verify(text),public.admin_email_otp_status()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_email_otp_issue(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_email_otp_verify(text),public.admin_email_otp_status() TO authenticated;
COMMIT;
