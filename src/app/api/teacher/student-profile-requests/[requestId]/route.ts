import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getTeacherAccountSession } from '@/server/teacher-accounts';
import { reviewStudentProfileChangeRequest } from '@/server/student-profile-requests';
import { readJson, sameOrigin } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
type Context = { params: Promise<{ requestId: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403, headers });
  const teacher = await getTeacherAccountSession(request);
  if (!teacher) return NextResponse.json({ error: 'Sessão docente necessária.' }, { status: 401, headers });
  const { requestId } = await context.params;
  if (!z.string().uuid().safeParse(requestId).success) return NextResponse.json({ error: 'Solicitação inválida.' }, { status: 400, headers });
  try {
    const input = z.object({ action: z.enum(['approve', 'reject']), note: z.string().trim().max(500).optional() }).strict().parse(await readJson(request, 2048));
    const result = await reviewStudentProfileChangeRequest(requestId, teacher.id, teacher.role === 'admin', input.action, input.note ?? '');
    if (!result.ok) {
      const status = result.reason === 'forbidden' ? 403 : result.reason === 'conflict' ? 409 : 404;
      const error = result.reason === 'forbidden' ? 'A solicitação está fora das turmas sob sua responsabilidade.'
        : result.reason === 'conflict' ? 'Os dados mudaram desde a solicitação. O aluno precisa enviar uma nova.'
          : 'Solicitação não encontrada ou já revisada.';
      return NextResponse.json({ error }, { status, headers });
    }
    return NextResponse.json({ ok: true, status: input.action === 'approve' ? 'approved' : 'rejected' }, { headers });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'Revise a ação e a observação.' }, { status: 400, headers });
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`teacher.student-profile-request.review failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível revisar a solicitação.' }, { status: 503, headers });
  }
}
