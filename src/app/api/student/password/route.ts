import { NextRequest, NextResponse } from 'next/server';
import { changeStudentPassword } from '@/server/student-passwords';
import { clearSessionCookie, readSessionToken } from '@/server/session';
import { readJson, sameOrigin, studentPasswordChangeSchema } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStoreHeaders = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: 'Origem da solicitação não permitida.' }, 403);
  const token = readSessionToken(request);
  if (!token) return json({ error: 'Entre novamente para alterar sua senha.' }, 401);

  try {
    const parsed = studentPasswordChangeSchema.safeParse(await readJson(request, 2048));
    if (!parsed.success) return json({ error: 'Informe a senha atual e duas senhas novas iguais com pelo menos 12 caracteres.' }, 400);
    const result = await changeStudentPassword(token, parsed.data.currentPassword, parsed.data.password);
    if (result === 'invalid_session') return json({ error: 'Sua sessão expirou. Entre novamente.' }, 401);
    if (result === 'invalid_current_password') return json({ error: 'A senha atual não confere.' }, 400);

    const response = json({ changed: true });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    if (error instanceof Response) return new Response(error.body, { status: error.status, headers: { ...Object.fromEntries(error.headers), ...noStoreHeaders } });
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`student.password.change failed (${code})`);
    return json({ error: 'Não foi possível alterar sua senha agora. Tente novamente.' }, 503);
  }
}
