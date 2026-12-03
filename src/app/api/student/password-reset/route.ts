import { NextRequest, NextResponse } from 'next/server';
import { allowStudentPasswordResetAttempt, completeStudentPasswordReset, studentPasswordResetRateLimitDigest } from '@/server/student-passwords';
import { readJson, sameOrigin, studentPasswordResetSchema } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStoreHeaders = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders });

function requestIdentity(request: NextRequest) {
  const address = request.headers.get('x-real-ip')?.trim()
    || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('user-agent')?.slice(0, 300)
    || 'unknown-client';
  return studentPasswordResetRateLimitDigest(address);
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: 'Origem da solicitação não permitida.' }, 403);
  try {
    if (!await allowStudentPasswordResetAttempt(requestIdentity(request))) {
      return json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' }, 429);
    }
    const parsed = studentPasswordResetSchema.safeParse(await readJson(request, 2048));
    if (!parsed.success) return json({ error: 'Informe a credencial temporária e duas senhas iguais com pelo menos 12 caracteres.' }, 400);
    await completeStudentPasswordReset(parsed.data.credential, parsed.data.password);
    return json({ reset: true });
  } catch (error) {
    if (error instanceof Response) return new Response(error.body, { status: error.status, headers: { ...Object.fromEntries(error.headers), ...noStoreHeaders } });
    const code = error instanceof Error && error.message === 'STUDENT_PASSWORD_RESET_CREDENTIAL_INVALID'
      ? error.message
      : error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    if (code === 'STUDENT_PASSWORD_RESET_CREDENTIAL_INVALID') {
      return json({ error: 'A credencial é inválida, já foi usada ou expirou.' }, 400);
    }
    console.error(`student.password-reset failed (${code})`);
    return json({ error: 'Não foi possível redefinir sua senha agora. Tente novamente.' }, 503);
  }
}
