import { NextRequest, NextResponse } from 'next/server';
import { findEnrolledStudentBySessionToken } from '@/server/repository';
import { listStudentPublishedAcademicEvaluations } from '@/server/academic-evaluations';
import { readSessionToken } from '@/server/session';
import { getPool } from '@/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const token = readSessionToken(request);
  const student = token ? await findEnrolledStudentBySessionToken(token) : null;
  if (!student) return NextResponse.json({ error: 'Entre em uma turma para consultar seu Painel.' }, { status: 401, headers });
  try {
    const [evaluations, gameflowsBalance, gameflowsEntries, instalabBalance, instalabEntries] = await Promise.all([
      listStudentPublishedAcademicEvaluations(student.id),
      getPool().query<{ balance: number | string }>(
        'SELECT COALESCE(SUM(amount),0)::bigint AS balance FROM metalab_gameflows_cafecoins_wallet_entries WHERE student_id=$1', [student.id]
      ),
      getPool().query(`
        SELECT id,amount,entry_type AS "entryType",description,created_at AS "createdAt"
        FROM metalab_gameflows_cafecoins_wallet_entries WHERE student_id=$1
        ORDER BY created_at DESC,id DESC LIMIT 50
      `, [student.id]),
      getPool().query<{ balance: number | string }>(
        'SELECT COALESCE(SUM(amount),0)::bigint AS balance FROM metalab_instalab_wallet_entries WHERE student_id=$1', [student.id]
      ),
      getPool().query(`
        SELECT id,amount,entry_type AS "entryType",description,created_at AS "createdAt"
        FROM metalab_instalab_wallet_entries WHERE student_id=$1
        ORDER BY created_at DESC,id DESC LIMIT 50
      `, [student.id])
    ]);
    return NextResponse.json({
      evaluations,
      wallets: {
        gameflows: { balance: Number(gameflowsBalance.rows[0]?.balance ?? 0), entries: gameflowsEntries.rows },
        instaflow: { balance: Number(instalabBalance.rows[0]?.balance ?? 0), entries: instalabEntries.rows }
      }
    }, { headers });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`student.panel.overview failed (${code})`);
    return NextResponse.json({ error: code === '42P01' ? 'O Painel financeiro depende da migration 025.' : 'Não foi possível carregar seu Painel agora.' }, { status: 503, headers });
  }
}
