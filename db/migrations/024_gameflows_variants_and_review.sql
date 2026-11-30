-- Additive only. Apply after checking the target database and its migration history.
ALTER TABLE gameflows_sessions
  ADD COLUMN IF NOT EXISTS result_status VARCHAR(24) NOT NULL DEFAULT 'legacy_unreviewed',
  ADD COLUMN IF NOT EXISTS result_version SMALLINT NOT NULL DEFAULT 0;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='gameflows_sessions_result_status_check') THEN
    ALTER TABLE gameflows_sessions ADD CONSTRAINT gameflows_sessions_result_status_check
      CHECK (result_status IN ('legacy_unreviewed','in_progress','awaiting_review','revision_pending','published'));
  END IF;
END $$;
ALTER TABLE gameflows_sessions DROP CONSTRAINT IF EXISTS gameflows_sessions_result_status_check;
ALTER TABLE gameflows_sessions ADD CONSTRAINT gameflows_sessions_result_status_check
  CHECK (result_status IN ('legacy_unreviewed','in_progress','awaiting_review','revision_pending','published'));
ALTER TABLE gameflows_sessions DROP CONSTRAINT IF EXISTS gameflows_sessions_result_version_check;
ALTER TABLE gameflows_sessions ADD CONSTRAINT gameflows_sessions_result_version_check CHECK (result_version BETWEEN 0 AND 99);

UPDATE gameflows_sessions SET result_status='in_progress'
WHERE state IN ('waiting','running','paused') AND result_status='legacy_unreviewed';
UPDATE gameflows_sessions SET result_status='awaiting_review'
WHERE state IN ('completed','ended') AND result_status='legacy_unreviewed';
ALTER TABLE gameflows_sessions ALTER COLUMN result_status SET DEFAULT 'in_progress';

ALTER TABLE gameflows_attempts DROP CONSTRAINT IF EXISTS gameflows_attempts_result_state_check;
ALTER TABLE gameflows_attempts ADD CONSTRAINT gameflows_attempts_result_state_check
  CHECK (result_state IN ('incorrect','partial','ambiguous','correct','pending_review'));
ALTER TABLE gameflows_attempts ADD COLUMN IF NOT EXISTS evaluation_details JSONB NOT NULL DEFAULT '{}'::JSONB;
ALTER TABLE gameflows_attempts DROP CONSTRAINT IF EXISTS gameflows_attempts_evaluation_details_check;
ALTER TABLE gameflows_attempts ADD CONSTRAINT gameflows_attempts_evaluation_details_check
  CHECK (jsonb_typeof(evaluation_details)='object');

CREATE TABLE IF NOT EXISTS gameflows_gate_variants (
  id UUID PRIMARY KEY,
  gate_id UUID NOT NULL REFERENCES gameflows_gates(id) ON DELETE RESTRICT,
  label VARCHAR(100) NOT NULL,
  difficulty VARCHAR(12) NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  public_payload JSONB NOT NULL CHECK (jsonb_typeof(public_payload)='object'),
  private_payload JSONB NOT NULL CHECK (jsonb_typeof(private_payload)='object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(gate_id,label)
);
CREATE INDEX IF NOT EXISTS gameflows_gate_variants_gate_idx ON gameflows_gate_variants(gate_id,difficulty);

CREATE TABLE IF NOT EXISTS gameflows_variant_assignments (
  session_id UUID NOT NULL,
  student_id UUID NOT NULL,
  gate_id UUID NOT NULL REFERENCES gameflows_gates(id) ON DELETE RESTRICT,
  variant_id UUID NOT NULL REFERENCES gameflows_gate_variants(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(session_id,student_id,gate_id),
  FOREIGN KEY(session_id,student_id) REFERENCES gameflows_participants(session_id,student_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS gameflows_variant_assignments_variant_idx ON gameflows_variant_assignments(variant_id);

CREATE TABLE IF NOT EXISTS gameflows_session_results (
  session_id UUID NOT NULL REFERENCES gameflows_sessions(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE RESTRICT,
  approved_xp INTEGER NOT NULL CHECK (approved_xp BETWEEN 0 AND 2000),
  completed_gates SMALLINT NOT NULL CHECK (completed_gates BETWEEN 0 AND 10),
  rank_position SMALLINT NOT NULL CHECK (rank_position BETWEEN 1 AND 500),
  published_by UUID NOT NULL REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(session_id,student_id)
);
CREATE INDEX IF NOT EXISTS gameflows_session_results_student_idx ON gameflows_session_results(student_id,published_at DESC);

CREATE TABLE IF NOT EXISTS gameflows_result_adjustments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES gameflows_sessions(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES metalab_students(id) ON DELETE RESTRICT,
  previous_xp INTEGER NOT NULL CHECK (previous_xp BETWEEN 0 AND 2000),
  new_xp INTEGER NOT NULL CHECK (new_xp BETWEEN 0 AND 2000),
  reason VARCHAR(1000) NOT NULL CHECK (length(trim(reason)) >= 5),
  actor_teacher_id UUID NOT NULL REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gameflows_result_adjustments_latest_idx ON gameflows_result_adjustments(session_id,student_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS gameflows_result_revisions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES gameflows_sessions(id) ON DELETE RESTRICT,
  previous_version SMALLINT NOT NULL CHECK (previous_version BETWEEN 1 AND 99),
  reason VARCHAR(1000) NOT NULL CHECK (length(trim(reason)) >= 5),
  actor_teacher_id UUID NOT NULL REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gameflows_result_revisions_latest_idx ON gameflows_result_revisions(session_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS gameflows_result_publications (
  session_id UUID NOT NULL REFERENCES gameflows_sessions(id) ON DELETE RESTRICT,
  version SMALLINT NOT NULL CHECK (version BETWEEN 1 AND 99),
  reason VARCHAR(1000) NOT NULL,
  results JSONB NOT NULL CHECK (jsonb_typeof(results)='array'),
  published_by UUID NOT NULL REFERENCES metalab_teacher_accounts(id) ON DELETE RESTRICT,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(session_id,version)
);

ALTER TABLE gameflows_session_events DROP CONSTRAINT IF EXISTS gameflows_session_events_event_type_check;
ALTER TABLE gameflows_session_events ADD CONSTRAINT gameflows_session_events_event_type_check CHECK (event_type IN (
  'session_created','participant_joined','session_started','session_paused','session_resumed','session_cancelled',
  'hint_released','fragment_redistributed','announcement','gate_attempt','gate_completed',
  'session_completed','session_ended','verdict_reviewed','result_adjusted','results_published','results_reopened'
));
