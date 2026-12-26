-- Trusted SQL Editor only. Switch after the new application and email settings
-- are installed and tested; for shared hosted DB, both builds must be updated.
-- No Auth users or enrolled authenticators are deleted. Existing grants revoked.
BEGIN;
DO $activate$
BEGIN
  UPDATE novamart_admin.email_otp_policy SET enabled=true,email_only=true
    WHERE singleton AND NOT email_only;
  IF FOUND THEN
    UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL;
    UPDATE novamart_admin.email_otp_challenges SET digest=NULL;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM novamart_admin.email_otp_policy WHERE singleton AND enabled AND email_only)
    THEN RAISE EXCEPTION 'Email verification policy is missing'; END IF;
END;$activate$;
COMMIT;
SELECT enabled AS administrator_email_otp_required,email_only AS authenticator_app_not_required
  FROM novamart_admin.email_otp_policy WHERE singleton;
