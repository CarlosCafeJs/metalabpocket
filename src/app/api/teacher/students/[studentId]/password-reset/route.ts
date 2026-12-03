import { NextRequest, NextResponse } from 'next/server';
import { getTeacherAccountSession } from '@/server/teacher-accounts';
import { issueStudentTemporaryPassword } from '@/server/student-passwords';
import { sameOrigin } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ studentId: string }> };
const headers = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });

export async function POST(request: NextRequest, context: RouteContext) {
  if (!sameOrigin(request)) return json({ error: 'Origem da solicitação não permitida.' }, 403);
  const teacher = await getTeacherAccountSession(request).catch(() => null);
  if (!teacher) return json({ error: 'Sessão do professor necessária.' }, 401);

  const studentId = (await context.params).studentId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(studentId)) {
    return json({ error: 'Aluno não encontrado ou fora das turmas sob sua responsabilidade.' }, 404);
  }

  try {
    const issued = await issueStudentTemporaryPassword(studentId, teacher.id, teacher.role);
    return json({ credential: issued.credential, expiresAt: issued.expiresAt });
  } catch (error) {
    const code = error instanceof Error && /^STUDENT_PASSWORD_RESET_[A-Z_]+$/u.test(error.message)
      ? error.message
      : error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    if (code === 'STUDENT_PASSWORD_RESET_TARGET_UNAVAILABLE') {
      return json({ error: 'Aluno não encontrado ou fora das turmas sob sua responsabilidade.' }, 404);
    }
    if (code === 'STUDENT_PASSWORD_RESET_ISSUER_UNAVAILABLE') {
      return json({ error: 'Sua sessão docente expirou. Entre novamente.' }, 401);
    }
    if (code === 'STUDENT_PASSWORD_RESET_ISSUE_RATE_LIMITED') {
      return json({ error: 'O limite de emissões foi atingido. Aguarde antes de tentar novamente.' }, 429);
    }
    console.error(`teacher.student.password-reset failed (${code})`);
    return json({ error: 'Não foi possível gerar a credencial temporária agora.' }, 503);
  }
}
