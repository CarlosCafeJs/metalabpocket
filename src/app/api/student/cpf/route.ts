import { NextRequest, NextResponse } from 'next/server';
import { regularizeStudentCpfForSession, findStudentBySessionToken } from '@/server/repository';
import { hashStudentCpf } from '@/server/student-credentials';
import { readSessionToken } from '@/server/session';
import { readJson, sameOrigin, studentCpfSchema } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: 'Origem da solicitação não permitida.' }, 403);

  const token = readSessionToken(request);
  if (!token) return json({ error: 'Entre na sua conta para regularizar o CPF.' }, 401);

  try {
    const student = await findStudentBySessionToken(token, { allowExpiredCpfPending: true });
    if (!student) return json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, 401);
    if (student.cpfStatus === 'complete') {
      return json({ error: 'Esta conta já possui CPF cadastrado. Alterações em um CPF existente seguem a solicitação de aprovação.' }, 409);
    }
    if (student.cpfStatus !== 'pending' && student.cpfStatus !== 'expired') {
      return json({ error: 'Não foi possível confirmar uma pendência de CPF nesta conta.' }, 409);
    }

    const body = await readJson(request, 2048);
    const parsed = studentCpfSchema.safeParse(body && typeof body === 'object' ? (body as Record<string, unknown>).cpf : undefined);
    if (!parsed.success) return json({ error: 'Informe um CPF válido.' }, 400);

    const digest = hashStudentCpf(parsed.data);
    const result = await regularizeStudentCpfForSession(token, digest);
    if (result === 'regularized') return json({ regularized: true });
    if (result === 'invalid_session') return json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, 401);
    if (result === 'already_regularized') {
      return json({ error: 'Esta conta já possui CPF cadastrado. Alterações em um CPF existente seguem a solicitação de aprovação.' }, 409);
    }
    return json({ error: 'A conta não possui uma pendência de CPF que possa ser regularizada.' }, 409);
  } catch (error) {
    if (error instanceof Response) {
      return new Response(error.body, { status: error.status, headers: { ...Object.fromEntries(error.headers), ...noStore } });
    }
    if (error instanceof Error && error.message === 'STUDENT_CPF_PEPPER_NOT_CONFIGURED') {
      console.error('student.cpf.regularize failed (STUDENT_CPF_PEPPER_NOT_CONFIGURED)');
      return json({ error: 'A regularização segura ainda não está configurada. Avise o responsável pelo sistema.' }, 503);
    }
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    if (code === '23505') return json({ error: 'Este CPF já está vinculado a outra conta.' }, 409);
    console.error('student.cpf.regularize failed (' + code + ')');
    return json({ error: 'Não foi possível regularizar o CPF agora. Tente novamente.' }, 503);
  }
}
