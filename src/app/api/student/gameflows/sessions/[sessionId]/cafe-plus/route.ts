import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { findEnrolledStudentBySessionToken } from '@/server/repository';
import { readSessionToken } from '@/server/session';
import { claimGameFlowCafePlus } from '@/server/gameflows-sessions';
import { readJson, sameOrigin } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };
type Context = { params: Promise<{ sessionId: string }> };

export async function POST(request: NextRequest, context: Context) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403, headers: noStore });
  const token = readSessionToken(request);
  const student = token ? await findEnrolledStudentBySessionToken(token).catch(() => null) : null;
  if (!student) return NextResponse.json({ error: 'Sua sessão expirou.' }, { status: 401, headers: noStore });
  const id = z.string().uuid().safeParse((await context.params).sessionId);
  if (!id.success) return NextResponse.json({ error: 'Operação não encontrada.' }, { status: 404, headers: noStore });
  try {
    const input = z.object({ gateId: z.string().uuid() }).strict().parse(await readJson(request, 2048));
    const result = await claimGameFlowCafePlus(id.data, input.gateId, student.id);
    if (result.kind === 'cafe-plus-claimed' || result.kind === 'cafe-plus-already-claimed') return NextResponse.json({ result }, { headers: noStore });
    const statuses: Record<string, number> = { 'not-participant': 403, paused: 409, 'not-running': 409, 'gate-locked': 409, 'no-cafe-plus-hint': 409, 'cafe-plus-not-released': 403 };
    const messages: Record<string, string> = { paused: 'A operação está pausada.', 'not-running': 'A operação não está recebendo ações.', 'gate-locked': 'Este gate não está liberado para consumo.', 'no-cafe-plus-hint': 'A pista bônus não está configurada para sua variante.', 'cafe-plus-not-released': 'O professor ainda não liberou esta pista.' };
    return NextResponse.json({ error: messages[result.kind] || 'Esta pista está fora do escopo da sua operação.' }, { status: statuses[result.kind] || 409, headers: noStore });
  } catch (error) {
    if (error instanceof Response) return new Response(error.body, { status: error.status, headers: new Headers([...error.headers, ...Object.entries(noStore)]) });
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'Gate inválido.' }, { status: 400, headers: noStore });
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`student.gameflows.cafe_plus.claim failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível preparar o Café Plus.' }, { status: 503, headers: noStore });
  }
}
