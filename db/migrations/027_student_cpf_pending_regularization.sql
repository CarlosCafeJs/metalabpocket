ALTER TABLE metalab_students
  ADD COLUMN IF NOT EXISTS cpf_pending_since TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cpf_pending_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cpf_regularized_at TIMESTAMPTZ;

ALTER TABLE metalab_students
  DROP CONSTRAINT IF EXISTS metalab_students_credentials_pair_check;

ALTER TABLE metalab_students
  ADD CONSTRAINT metalab_students_credentials_pair_check
  CHECK (
    (
      password_hash IS NULL
      AND cpf_digest IS NULL
      AND cpf_pending_since IS NULL
      AND cpf_pending_expires_at IS NULL
    )
    OR (
      password_hash IS NOT NULL
      AND (
        (cpf_digest IS NOT NULL AND cpf_pending_since IS NULL AND cpf_pending_expires_at IS NULL)
        OR (
          cpf_digest IS NULL
          AND cpf_pending_since IS NOT NULL
          AND cpf_pending_expires_at IS NOT NULL
          AND cpf_pending_since = created_at
          AND cpf_pending_expires_at = cpf_pending_since + INTERVAL '24 hours'
        )
      )
    )
  );

ALTER TABLE metalab_students
  ADD CONSTRAINT metalab_students_cpf_regularized_at_check
  CHECK (cpf_regularized_at IS NULL OR cpf_digest IS NOT NULL);

CREATE INDEX IF NOT EXISTS metalab_students_cpf_pending_expiry_idx
  ON metalab_students (cpf_pending_expires_at)
  WHERE cpf_digest IS NULL AND cpf_pending_expires_at IS NOT NULL;

COMMENT ON COLUMN metalab_students.cpf_pending_since IS
  'Database timestamp matching account creation for an explicitly pending CPF.';
COMMENT ON COLUMN metalab_students.cpf_pending_expires_at IS
  'Hard server-side cutoff for provisional access; exactly 24 hours after cpf_pending_since.';
COMMENT ON COLUMN metalab_students.cpf_regularized_at IS
  'Database timestamp when an initially pending CPF was first supplied and validated.';
