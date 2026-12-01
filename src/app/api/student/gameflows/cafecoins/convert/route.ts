import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { findEnrolledStudentBySessionToken } from '@/server/repository';
import { readSessionToken } from '@/server/session';
import { getPool, transaction } from '@/server/db';
import { readJson, sameOrigin } from '@/server/validation';
import { lockStudentForWallet } from '@/server/student-profile-requests';
import { getInstaFlowConversionAmount } from '@/domain/cafecoins-policy.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403, headers });
  const token = readSessionToken(request);
  const student = token ? await findEnrolledStudentBySessionToken(token) : null;
  if (!student) return NextResponse.json({ error: 'Sua sessão expirou ou sua conta não participa de uma turma.' }, { status: 401, headers });
  try {
    const input = z.object({
      amount: z.number().int().min(1000).max(2_147_483_000).multipleOf(1000),
      requestId: z.string().uuid()
    }).strict().parse(await readJson(request, 2048));
    const conversion = await transaction(async client => {
      if (!await lockStudentForWallet(client, student.id)) return { kind: 'student_missing' as const };
      const operationKey = `conversion:${student.id}:${input.requestId}`;
      const existing = await client.query<{ id: string; amount: number }>(
        "SELECT id,amount FROM metalab_gameflows_cafecoins_wallet_entries WHERE operation_key=$1 AND entry_type='conversion'",
        [operationKey]
      );
      if (existing.rows[0]) return { kind: 'duplicate' as const, amount: Math.abs(Number(existing.rows[0].amount)) };
      const balance = await client.query<{ balance: number | string }>(
        'SELECT COALESCE(SUM(amount),0)::bigint AS balance FROM metalab_gameflows_cafecoins_wallet_entries WHERE student_id=$1',
        [student.id]
      );
      const available = Number(balance.rows[0]?.balance ?? 0);
      if (available < input.amount) return { kind: 'insufficient' as const, available };
      const assignment = await client.query<{ class_id: string | null }>(
        'SELECT class_id FROM metalab_student_class_assignments WHERE student_id=$1', [student.id]
      );
      const destinationAmount = getInstaFlowConversionAmount(input.amount)!;
      const sourceId = randomUUID();
      const description = `Conversão de ${input.amount} GameFlows CaféCoins`;
      await client.query(`
        INSERT INTO metalab_gameflows_cafecoins_wallet_entries
          (id,student_id,amount,entry_type,description,operation_key,class_id,metadata)
        VALUES($1,$2,$3,'conversion',$4,$5,$6,$7::jsonb)
      `, [sourceId,student.id,-input.amount,description,operationKey,assignment.rows[0]?.class_id ?? null,JSON.stringify({ ratio: '1000:10', destination: 'instaflow' })]);
      await client.query(`
        INSERT INTO metalab_instalab_wallet_entries
          (id,student_id,amount,entry_type,description,operation_key,metadata)
        VALUES($1,$2,$3,'gameflows_conversion',$4,$5,$6::jsonb)
      `, [randomUUID(),student.id,destinationAmount,`${destinationAmount} CaféCoins convertidas do GameFlows`,operationKey,JSON.stringify({ sourceEntryId: sourceId, sourceAmount: input.amount, ratio: '1000:10' })]);
      return { kind: 'converted' as const, amount: input.amount, received: destinationAmount };
    });
    if (conversion.kind === 'student_missing') return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404, headers });
    if (conversion.kind === 'insufficient') return NextResponse.json({ error: `Saldo insuficiente. Você tem ${conversion.available} CaféCoins do GameFlows.` }, { status: 409, headers });
    if (conversion.kind === 'duplicate') return NextResponse.json({ ok: true, duplicate: true, amount: conversion.amount, received: conversion.amount / 100 }, { headers });
    return NextResponse.json({ ok: true, amount: conversion.amount, received: conversion.received }, { status: 201, headers });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'A conversão deve usar um múltiplo de 1.000 CaféCoins do GameFlows.' }, { status: 400, headers });
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`student.gameflows-cafecoins.convert failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível concluir a conversão.' }, { status: 503, headers });
  }
}
