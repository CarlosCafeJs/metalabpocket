-- Temporary student password credentials are one-use, short-lived verifiers.
-- The credential itself is returned once to the authorized teacher and is
-- never persisted in plaintext.
CREATE TABLE IF NOT EXISTS metalab_student_password_reset_credentials (
  id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE CASCADE,
  issued_by_teacher_id UUID NOT NULL REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  token_digest CHAR(64) NOT NULL UNIQUE CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  issued_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CONSTRAINT metalab_student_password_reset_expiry_check
    CHECK (expires_at = issued_at + INTERVAL '5 minutes'),
  CONSTRAINT metalab_student_password_reset_terminal_state_check
    CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);

CREATE INDEX IF NOT EXISTS metalab_student_password_reset_student_issued_idx
  ON metalab_student_password_reset_credentials (student_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS metalab_student_password_reset_issuer_issued_idx
  ON metalab_student_password_reset_credentials (issued_by_teacher_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS metalab_student_password_reset_rate_limits (
  bucket_digest CHAR(64) PRIMARY KEY CHECK (bucket_digest ~ '^[0-9a-f]{64}$'),
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS metalab_student_password_reset_rate_limits_updated_idx
  ON metalab_student_password_reset_rate_limits (updated_at);

CREATE TABLE IF NOT EXISTS metalab_student_security_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE CASCADE,
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('student','teacher')),
  actor_teacher_id UUID REFERENCES metalab_teacher_accounts(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN (
    'temporary_password_issued',
    'password_reset_completed',
    'password_changed'
  )),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT metalab_student_security_actor_check CHECK (
    (actor_type = 'teacher' AND actor_teacher_id IS NOT NULL)
    OR (actor_type = 'student' AND actor_teacher_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS metalab_student_security_events_student_idx
  ON metalab_student_security_events (student_id, occurred_at DESC);

COMMENT ON TABLE metalab_student_password_reset_credentials IS
  'Single-use scrypt-password reset verifiers; expiry is exactly five minutes after database issuance.';
COMMENT ON TABLE metalab_student_password_reset_rate_limits IS
  'Short-lived HMAC pseudonymous buckets used to throttle unauthenticated password-reset attempts.';
