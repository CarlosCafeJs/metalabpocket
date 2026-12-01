import { NextRequest, NextResponse } from 'next/server';
import { getTeacherAccountSession } from '@/server/teacher-accounts';
import { listTeacherProfileChangeRequests } from '@/server/student-profile-requests';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const teacher = await getTeacherAccountSession(request);
  if (!teacher) return NextResponse.json({ error: 'Sessão docente necessária.' }, { status: 401, headers });
  try {
    const requests = await listTeacherProfileChangeRequests(teacher.id, teacher.role === 'admin');
    return NextResponse.json({ requests }, { headers });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`teacher.student-profile-requests.list failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível carregar as solicitações de perfil.' }, { status: 503, headers });
  }
}
