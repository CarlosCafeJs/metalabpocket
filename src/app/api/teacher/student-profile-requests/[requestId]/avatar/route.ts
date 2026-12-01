import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/server/db';
import { getTeacherAccountSession } from '@/server/teacher-accounts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ requestId: string }> };

export async function GET(request: NextRequest, context: Context) {
  const teacher = await getTeacherAccountSession(request);
  if (!teacher) return new NextResponse(null, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { requestId } = await context.params;
  try {
    const result = await getPool().query<{ image: Buffer; mime_type: string }>(`
      SELECT request.requested_avatar_data AS image,request.requested_avatar_mime_type AS mime_type
      FROM metalab_student_profile_change_requests request
      LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id=request.student_id
      LEFT JOIN metalab_classes classroom ON classroom.id=assignment.class_id
      WHERE request.id=$1 AND request.status='pending' AND request.avatar_action='replace'
        AND ($2::boolean OR (classroom.id=request.class_id AND classroom.responsible_teacher_id=$3))
      LIMIT 1
    `, [requestId, teacher.role === 'admin', teacher.id]);
    const image = result.rows[0];
    if (!image) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return new NextResponse(new Uint8Array(image.image), { headers: {
      'Content-Type': image.mime_type,
      'Content-Length': String(image.image.byteLength),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline'
    } });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`teacher.student-profile-request.avatar.read failed (${code})`);
    return new NextResponse(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
