import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getPool, transaction } from '@/server/db';

export type StudentProfileChangeInput = {
  fullName?: string;
  bio?: string;
  avatarAction?: 'replace' | 'remove';
  avatarData?: Buffer;
  avatarMimeType?: string;
};

export async function createStudentProfileChangeRequest(studentId: string, input: StudentProfileChangeInput) {
  return transaction(async client => {
    const current = await client.query<{
      full_name: string;
      profile_bio: string;
      has_avatar: boolean;
      class_id: string | null;
    }>(`
      SELECT student.full_name,student.profile_bio,
        student.instalab_avatar_data IS NOT NULL AS has_avatar,
        assignment.class_id
      FROM metalab_students student
      LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id=student.id
      WHERE student.id=$1 AND student.archived_at IS NULL
      FOR UPDATE OF student
    `, [studentId]);
    const row = current.rows[0];
    if (!row) return { ok: false as const, reason: 'student_not_found' as const };

    const requested: Record<string, string> = {};
    if (input.fullName !== undefined && input.fullName !== row.full_name) requested.fullName = input.fullName;
    if (input.bio !== undefined && input.bio !== row.profile_bio) requested.bio = input.bio;
    const avatarAction = input.avatarAction;
    if (avatarAction === 'remove' && !row.has_avatar) return { ok: false as const, reason: 'no_changes' as const };
    if (!Object.keys(requested).length && !avatarAction) return { ok: false as const, reason: 'no_changes' as const };

    const id = randomUUID();
    await client.query(`
      INSERT INTO metalab_student_profile_change_requests(
        id,student_id,class_id,previous_value,requested_value,avatar_action,requested_avatar_data,requested_avatar_mime_type
      ) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8)
    `, [
      id,
      studentId,
      row.class_id,
      JSON.stringify({ fullName: row.full_name, bio: row.profile_bio, hasAvatar: row.has_avatar }),
      JSON.stringify(requested),
      avatarAction ?? null,
      input.avatarData ?? null,
      input.avatarMimeType ?? null
    ]);
    return { ok: true as const, id };
  });
}

export async function getStudentLatestProfileChangeRequest(studentId: string) {
  const result = await getPool().query(`
    SELECT id,status,requested_value AS "requestedValue",avatar_action AS "avatarAction",
      created_at AS "createdAt",reviewed_at AS "reviewedAt",review_note AS "reviewNote"
    FROM metalab_student_profile_change_requests
    WHERE student_id=$1
    ORDER BY created_at DESC LIMIT 1
  `, [studentId]);
  return result.rows[0] ?? null;
}

export async function listTeacherProfileChangeRequests(teacherId: string | null, isAdmin: boolean) {
  const result = await getPool().query(`
    SELECT request.id,request.student_id AS "studentId",student.full_name AS "studentName",
      classroom.id AS "classId",classroom.name AS "className",
      request.previous_value AS "previousValue",request.requested_value AS "requestedValue",
      request.avatar_action AS "avatarAction",request.requested_avatar_mime_type AS "avatarMimeType",
      request.created_at AS "createdAt"
    FROM metalab_student_profile_change_requests request
    JOIN metalab_students student ON student.id=request.student_id
    LEFT JOIN metalab_classes classroom ON classroom.id=request.class_id
    WHERE request.status='pending'
      AND ($2::boolean OR classroom.responsible_teacher_id=$1)
    ORDER BY request.created_at ASC
    LIMIT 200
  `, [teacherId, isAdmin]);
  return result.rows;
}

export async function reviewStudentProfileChangeRequest(
  requestId: string,
  reviewerId: string,
  isAdmin: boolean,
  action: 'approve' | 'reject',
  reviewNote = ''
) {
  return transaction(async client => {
    const result = await client.query<{
      id: string;
      student_id: string;
      class_id: string | null;
      previous_value: { fullName: string; bio: string; hasAvatar: boolean };
      requested_value: Record<string, string>;
      avatar_action: 'replace' | 'remove' | null;
      requested_avatar_data: Buffer | null;
      requested_avatar_mime_type: string | null;
    }>(`
      SELECT id,student_id,class_id,previous_value,requested_value,avatar_action,
        requested_avatar_data,requested_avatar_mime_type
      FROM metalab_student_profile_change_requests
      WHERE id=$1 AND status='pending'
      FOR UPDATE
    `, [requestId]);
    const request = result.rows[0];
    if (!request) return { ok: false as const, reason: 'not_found' as const };

    const current = await client.query<{
      full_name: string;
      profile_bio: string;
      has_avatar: boolean;
    }>(`
      SELECT student.full_name,student.profile_bio,
        student.instalab_avatar_data IS NOT NULL AS has_avatar
      FROM metalab_students student
      WHERE student.id=$1 AND student.archived_at IS NULL
      FOR UPDATE OF student
    `, [request.student_id]);
    const student = current.rows[0];
    if (!student) return { ok: false as const, reason: 'student_not_found' as const };
    const assignment = await client.query<{ class_id: string; responsible_teacher_id: string | null }>(`
      SELECT assignment.class_id,classroom.responsible_teacher_id
      FROM metalab_student_class_assignments assignment
      JOIN metalab_classes classroom ON classroom.id=assignment.class_id
      WHERE assignment.student_id=$1
      FOR UPDATE OF assignment,classroom
    `, [request.student_id]);
    const currentClass = assignment.rows[0];
    if (!isAdmin && (!request.class_id || !currentClass || currentClass.class_id !== request.class_id || currentClass.responsible_teacher_id !== reviewerId)) {
      return { ok: false as const, reason: 'forbidden' as const };
    }

    if (action === 'approve') {
      const requested = request.requested_value ?? {};
      const previous = request.previous_value;
      const stale = (Object.hasOwn(requested, 'fullName') && student.full_name !== previous.fullName)
        || (Object.hasOwn(requested, 'bio') && student.profile_bio !== previous.bio)
        || (request.avatar_action !== null && student.has_avatar !== previous.hasAvatar);
      if (stale) {
        await client.query(`UPDATE metalab_student_profile_change_requests SET status='conflict',reviewer_teacher_id=$2,review_note='Os dados mudaram desde a solicitação.',reviewed_at=NOW() WHERE id=$1`, [requestId, reviewerId]);
        return { ok: false as const, reason: 'conflict' as const };
      }
      await client.query(`
        UPDATE metalab_students SET
          full_name=CASE WHEN $2::boolean THEN $3 ELSE full_name END,
          profile_bio=CASE WHEN $4::boolean THEN $5 ELSE profile_bio END,
          instalab_avatar_data=CASE WHEN $6::text='remove' THEN NULL WHEN $6::text='replace' THEN $7 ELSE instalab_avatar_data END,
          instalab_avatar_mime_type=CASE WHEN $6::text='remove' THEN NULL WHEN $6::text='replace' THEN $8 ELSE instalab_avatar_mime_type END,
          updated_at=NOW()
        WHERE id=$1 AND archived_at IS NULL
      `, [
        request.student_id,
        Object.hasOwn(requested, 'fullName'), requested.fullName ?? null,
        Object.hasOwn(requested, 'bio'), requested.bio ?? null,
        request.avatar_action, request.requested_avatar_data, request.requested_avatar_mime_type
      ]);
    }

    await client.query(`
      UPDATE metalab_student_profile_change_requests
      SET status=$2,reviewer_teacher_id=$3,review_note=$4,reviewed_at=NOW()
      WHERE id=$1
    `, [requestId, action === 'approve' ? 'approved' : 'rejected', reviewerId, reviewNote.trim().slice(0, 500) || null]);
    return { ok: true as const };
  });
}

export async function lockStudentForWallet(client: PoolClient, studentId: string) {
  const result = await client.query('SELECT id FROM metalab_students WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [studentId]);
  return Boolean(result.rowCount);
}
