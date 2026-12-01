-- CaféFlow Lab student profile approvals and a distinct GameFlows CaféCoins ledger.
-- Additive only: current profile data, grades, XP, posts, and wallet entries remain intact.

CREATE TABLE IF NOT EXISTS metalab_student_profile_change_requests (
  id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE RESTRICT,
  class_id UUID REFERENCES metalab_classes(id) ON DELETE SET NULL,
  previous_value JSONB NOT NULL,
  requested_value JSONB NOT NULL DEFAULT '{}'::JSONB,
  avatar_action VARCHAR(8) CHECK (avatar_action IN ('replace','remove')),
  requested_avatar_data BYTEA,
  requested_avatar_mime_type VARCHAR(40),
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','conflict')),
  reviewer_teacher_id UUID REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  review_note VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  CONSTRAINT metalab_student_profile_request_avatar_check CHECK (
    (avatar_action IS NULL AND requested_avatar_data IS NULL AND requested_avatar_mime_type IS NULL)
    OR (avatar_action='remove' AND requested_avatar_data IS NULL AND requested_avatar_mime_type IS NULL)
    OR (avatar_action='replace' AND requested_avatar_data IS NOT NULL AND requested_avatar_mime_type IN ('image/jpeg','image/png','image/webp'))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS metalab_student_profile_request_pending_student_uidx
  ON metalab_student_profile_change_requests(student_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS metalab_student_profile_request_class_status_idx
  ON metalab_student_profile_change_requests(class_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS metalab_gameflows_cafecoins_wallet_entries (
  id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL,
  entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('teacher_award','conversion')),
  description VARCHAR(240) NOT NULL,
  operation_key TEXT NOT NULL UNIQUE,
  actor_teacher_id UUID REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  class_id UUID REFERENCES metalab_classes(id) ON DELETE RESTRICT,
  source_session_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT metalab_gameflows_cafecoins_entry_rules_check CHECK (
    (entry_type='teacher_award' AND amount > 0 AND actor_teacher_id IS NOT NULL AND class_id IS NOT NULL AND source_session_id IS NOT NULL)
    OR (entry_type='conversion' AND amount < 0 AND amount % 1000 = 0 AND actor_teacher_id IS NULL AND source_session_id IS NULL)
  ),
  CONSTRAINT metalab_gameflows_cafecoins_published_result_fk
    FOREIGN KEY(source_session_id,student_id) REFERENCES gameflows_session_results(session_id,student_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS metalab_gameflows_cafecoins_student_time_idx
  ON metalab_gameflows_cafecoins_wallet_entries(student_id,created_at DESC,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS metalab_gameflows_cafecoins_published_result_award_uidx
  ON metalab_gameflows_cafecoins_wallet_entries(source_session_id,student_id) WHERE entry_type='teacher_award';

CREATE OR REPLACE FUNCTION metalab_reject_gameflows_cafecoins_wallet_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'GameFlows CaféCoins wallet entries are immutable' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS metalab_gameflows_cafecoins_wallet_immutable ON metalab_gameflows_cafecoins_wallet_entries;
CREATE TRIGGER metalab_gameflows_cafecoins_wallet_immutable
  BEFORE UPDATE OR DELETE ON metalab_gameflows_cafecoins_wallet_entries
  FOR EACH ROW EXECUTE FUNCTION metalab_reject_gameflows_cafecoins_wallet_mutation();

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='metalab_instalab_wallet_entries'::regclass
      AND conname='metalab_instalab_wallet_entry_type_cafecoins_check'
  ) THEN
    ALTER TABLE metalab_instalab_wallet_entries
      ADD CONSTRAINT metalab_instalab_wallet_entry_type_cafecoins_check
      CHECK (entry_type IN ('post_reward','like_reward','comment_reward','ad_spend','refund','reversal','adjustment','gameflows_conversion')) NOT VALID;
  END IF;
END $$;
ALTER TABLE metalab_instalab_wallet_entries
  DROP CONSTRAINT IF EXISTS metalab_instalab_wallet_entry_type_check;

