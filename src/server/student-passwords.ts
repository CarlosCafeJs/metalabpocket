import 'server-only';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { getPool, transaction } from '@/server/db';
import { hashStudentPassword, verifyStudentPassword } from '@/server/student-credentials';
import { hashSessionToken, isSessionToken } from '@/server/session';

const credentialDigest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

export async function temporaryStudentCredentialStatus(studentId: string, value: string): Promise<'active' | 'expired' | null> {
  if (!/^[A-Za-z0-9_-]{43}$/u.test(value)) return null;
  const result = await getPool().query<{ usable: boolean }>(`
    SELECT consumed_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp() AS usable
    FROM metalab_student_password_reset_credentials
    WHERE student_id=$1 AND token_digest=$2
    LIMIT 1
  `, [studentId, credentialDigest(value)]);
  const row = result.rows[0];
  return row ? (row.usable ? 'active' : 'expired') : null;
}

function rateLimitPepper() {
  return process.env.EDUCAFE_STUDENT_CPF_PEPPER
    || process.env.METALAB_STUDENT_CPF_PEPPER
    || process.env.DATABASE_URL
    || 'cafeflow-local-password-reset-rate-limit';
}

export function studentPasswordResetRateLimitDigest(identity: string) {
  return createHmac('sha256', rateLimitPepper())
    .update('cafeflow-student-password-reset-rate-limit\0', 'utf8')
    .update(identity, 'utf8')
    .digest('hex');
}

export async function allowStudentPasswordResetAttempt(bucketDigest: string) {
  return transaction(async client => {
    await client.query(`
      DELETE FROM metalab_student_password_reset_rate_limits
      WHERE updated_at < clock_timestamp() - INTERVAL '1 day'
    `);
    const result = await client.query<{ request_count: number }>(`
      INSERT INTO metalab_student_password_reset_rate_limits
        (bucket_digest, window_started_at, request_count, updated_at)
      VALUES ($1, clock_timestamp(), 1, clock_timestamp())
      ON CONFLICT (bucket_digest) DO UPDATE SET
        window_started_at = CASE
          WHEN metalab_student_password_reset_rate_limits.window_started_at <= clock_timestamp() - INTERVAL '15 minutes'
            THEN clock_timestamp()
          ELSE metalab_student_password_reset_rate_limits.window_started_at
        END,
        request_count = CASE
          WHEN metalab_student_password_reset_rate_limits.window_started_at <= clock_timestamp() - INTERVAL '15 minutes'
            THEN 1
          ELSE metalab_student_password_reset_rate_limits.request_count + 1
        END,
        updated_at = clock_timestamp()
      RETURNING request_count
    `, [bucketDigest]);
    return Number(result.rows[0]?.request_count || 0) <= 30;
  });
}

export async function issueStudentTemporaryPassword(studentId: string, teacherId: string, role: 'teacher' | 'admin') {
  const credential = randomBytes(32).toString('base64url');
  const tokenDigest = credentialDigest(credential);
  return transaction(async client => {
    const issuer = await client.query<{ account_role: 'teacher' | 'admin' }>(`
      SELECT account_role FROM metalab_teacher_accounts
      WHERE id=$1 AND account_state='active'
      FOR UPDATE
    `, [teacherId]);
    if (issuer.rows[0]?.account_role !== role) throw new Error('STUDENT_PASSWORD_RESET_ISSUER_UNAVAILABLE');

    const student = await client.query(`
      SELECT id FROM metalab_students
      WHERE id=$1 AND archived_at IS NULL AND password_hash IS NOT NULL
      FOR UPDATE
    `, [studentId]);
    if (!student.rowCount) throw new Error('STUDENT_PASSWORD_RESET_TARGET_UNAVAILABLE');

    if (role === 'teacher') {
      const ownership = await client.query(`
        SELECT classroom.id
        FROM metalab_student_class_assignments assignment
        JOIN metalab_classes classroom ON classroom.id=assignment.class_id
        WHERE assignment.student_id=$1 AND classroom.responsible_teacher_id=$2
        LIMIT 1
        FOR SHARE OF assignment, classroom
      `, [studentId, teacherId]);
      if (!ownership.rowCount) throw new Error('STUDENT_PASSWORD_RESET_TARGET_UNAVAILABLE');
    }

    const counts = await client.query<{ teacher_count: number; student_count: number }>(`
      SELECT
        COUNT(*) FILTER (WHERE issued_by_teacher_id=$2)::integer AS teacher_count,
        COUNT(*) FILTER (WHERE student_id=$1)::integer AS student_count
      FROM metalab_student_password_reset_credentials
      WHERE issued_at > clock_timestamp() - INTERVAL '1 hour'
        AND (issued_by_teacher_id=$2 OR (student_id=$1 AND issued_by_teacher_id=$2))
    `, [studentId, teacherId]);
    if (Number(counts.rows[0]?.teacher_count || 0) >= 60 || Number(counts.rows[0]?.student_count || 0) >= 3) {
      throw new Error('STUDENT_PASSWORD_RESET_ISSUE_RATE_LIMITED');
    }

    await client.query(`
      UPDATE metalab_student_password_reset_credentials
      SET revoked_at=clock_timestamp()
      WHERE student_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL
    `, [studentId]);
    const inserted = await client.query<{ expires_at: Date | string }>(`
      WITH issuance AS (SELECT clock_timestamp() AS issued_at)
      INSERT INTO metalab_student_password_reset_credentials
        (id, student_id, issued_by_teacher_id, token_digest, issued_at, expires_at)
      SELECT $1, $2, $3, $4, issuance.issued_at, issuance.issued_at + INTERVAL '5 minutes'
      FROM issuance
      RETURNING expires_at
    `, [randomUUID(), studentId, teacherId, tokenDigest]);
    await client.query(`
      INSERT INTO metalab_student_security_events (student_id, actor_type, actor_teacher_id, event_type)
      VALUES ($1, 'teacher', $2, 'temporary_password_issued')
    `, [studentId, teacherId]);
    return {
      credential,
      expiresAt: (inserted.rows[0].expires_at instanceof Date
        ? inserted.rows[0].expires_at
        : new Date(inserted.rows[0].expires_at)).toISOString()
    };
  });
}

export async function completeStudentPasswordReset(credential: string, newPassword: string) {
  const digest = credentialDigest(credential);
  return transaction(async client => {
    const selected = await client.query<{ id: string; student_id: string }>(`
      SELECT reset.id, reset.student_id
      FROM metalab_student_password_reset_credentials reset
      JOIN metalab_students student ON student.id=reset.student_id
      WHERE reset.token_digest=$1
        AND reset.consumed_at IS NULL AND reset.revoked_at IS NULL
        AND reset.expires_at > clock_timestamp()
        AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
      FOR UPDATE OF reset, student
    `, [digest]);
    const reset = selected.rows[0];
    if (!reset) throw new Error('STUDENT_PASSWORD_RESET_CREDENTIAL_INVALID');

    const newHash = await hashStudentPassword(newPassword);
    const update = await client.query(`
      UPDATE metalab_students SET password_hash=$2, updated_at=clock_timestamp()
      WHERE id=$1 AND archived_at IS NULL
    `, [reset.student_id, newHash]);
    const consumed = await client.query(`
      UPDATE metalab_student_password_reset_credentials
      SET consumed_at=clock_timestamp()
      WHERE id=$1 AND consumed_at IS NULL AND revoked_at IS NULL
        AND expires_at > clock_timestamp()
    `, [reset.id]);
    if (!update.rowCount || !consumed.rowCount) throw new Error('STUDENT_PASSWORD_RESET_CREDENTIAL_INVALID');
    await client.query(`
      UPDATE metalab_student_sessions
      SET revoked_at=COALESCE(revoked_at, clock_timestamp())
      WHERE student_id=$1 AND revoked_at IS NULL
    `, [reset.student_id]);
    await client.query(`
      INSERT INTO metalab_student_security_events (student_id, actor_type, event_type)
      VALUES ($1, 'student', 'password_reset_completed')
    `, [reset.student_id]);
    return true;
  });
}

export async function changeStudentPassword(sessionToken: string, currentPassword: string, newPassword: string) {
  if (!isSessionToken(sessionToken)) return 'invalid_session' as const;
  return transaction(async client => {
    const selected = await client.query<{ id: string; password_hash: string }>(`
      SELECT student.id, student.password_hash
      FROM metalab_student_sessions session
      JOIN metalab_students student ON student.id=session.student_id
      WHERE session.token_hash=$1 AND session.revoked_at IS NULL
        AND session.expires_at > clock_timestamp()
        AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
        AND (student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at > clock_timestamp())
      FOR UPDATE OF session, student
    `, [hashSessionToken(sessionToken)]);
    const student = selected.rows[0];
    if (!student) return 'invalid_session' as const;
    if (!await verifyStudentPassword(currentPassword, student.password_hash)) return 'invalid_current_password' as const;

    const newHash = await hashStudentPassword(newPassword);
    await client.query(`
      UPDATE metalab_students SET password_hash=$2, updated_at=clock_timestamp()
      WHERE id=$1 AND archived_at IS NULL
    `, [student.id, newHash]);
    await client.query(`
      UPDATE metalab_student_sessions
      SET revoked_at=COALESCE(revoked_at, clock_timestamp())
      WHERE student_id=$1 AND revoked_at IS NULL
    `, [student.id]);
    await client.query(`
      INSERT INTO metalab_student_security_events (student_id, actor_type, event_type)
      VALUES ($1, 'student', 'password_changed')
    `, [student.id]);
    return 'changed' as const;
  });
}
