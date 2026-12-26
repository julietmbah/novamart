-- Run only after testing the new UI and configuring BOTH hosted environments.
-- Existing admin sessions are revoked. Sign in again with password and TOTP.
BEGIN;
UPDATE novamart_admin.email_otp_policy SET enabled=true WHERE singleton AND NOT enabled;
UPDATE novamart_admin.staff_sessions SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL AND email_verified_at IS NULL;
COMMIT;
SELECT enabled AS administrator_email_otp_required FROM novamart_admin.email_otp_policy WHERE singleton;
