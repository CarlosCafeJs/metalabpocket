import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getTeacherAccountSession } from '@/server/teacher-accounts';
import { getPool, transaction } from '@/server/db';
import { readJson, sameOrigin } from '@/server/validation';
import { lockStudentForWallet } from '@/server/student-profile-requests';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const teacher = await getTeacherAccountSession(request);
  if (!teacher) return NextResponse.json({ error: 'Sessão docente necessária.' }, { status: 401, headers });
  try {
    const results = await getPool().query(`
      SELECT result.session_id AS "sessionId",result.student_id AS "studentId",
        student.full_name AS "studentName",classroom.id AS "classId",classroom.name AS "className",
        investigation.title AS "caseTitle",result.approved_xp AS "approvedXp",
        result.completed_gates AS "completedGates",result.rank_position AS "rankPosition",
        result.published_at AS "publishedAt"
      FROM gameflows_session_results result
      JOIN gameflows_sessions session ON session.id=result.session_id
      JOIN gameflows_cases investigation ON investigation.id=session.case_id
      JOIN metalab_classes classroom ON classroom.id=session.class_id
      JOIN metalab_students student ON student.id=result.student_id AND student.archived_at IS NULL
      WHERE ($1::boolean OR classroom.responsible_teacher_id=$2)
        AND NOT EXISTS (
          SELECT 1 FROM metalab_gameflows_cafecoins_wallet_entries award
          WHERE award.entry_type='teacher_award' AND award.source_session_id=result.session_id AND award.student_id=result.student_id
        )
      ORDER BY result.published_at DESC,result.rank_position ASC
      LIMIT 200
    `, [teacher.role === 'admin', teacher.id]);
    return NextResponse.json({ results: results.rows }, { headers });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`teacher.gameflows-cafecoins.results.list failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível listar os resultados publicados.' }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403, headers });
  const teacher = await getTeacherAccountSession(request);
  if (!teacher) return NextResponse.json({ error: 'Sessão docente necessária.' }, { status: 401, headers });
  try {
    const input = z.object({
      sessionId: z.string().uuid(),
      studentId: z.string().uuid(),
      amount: z.number().int().min(1).max(1_000_000),
      description: z.string().trim().min(3).max(240),
      requestId: z.string().uuid()
    }).strict().parse(await readJson(request, 4096));
    const result = await transaction(async client => {
      if (!await lockStudentForWallet(client, input.studentId)) return { kind: 'student_missing' as const };
      const published = await client.query<{
        class_id: string;
        class_name: string;
        responsible_teacher_id: string | null;
        case_title: string;
        approved_xp: number;
        completed_gates: number;
        rank_position: number;
        published_at: Date | string;
      }>(`
        SELECT classroom.id AS class_id,classroom.name AS class_name,classroom.responsible_teacher_id,
          investigation.title AS case_title,result.approved_xp,result.completed_gates,result.rank_position,result.published_at
        FROM gameflows_session_results result
        JOIN gameflows_sessions session ON session.id=result.session_id
        JOIN gameflows_cases investigation ON investigation.id=session.case_id
        JOIN metalab_classes classroom ON classroom.id=session.class_id
        WHERE result.session_id=$1 AND result.student_id=$2
        FOR UPDATE OF result,session,classroom
      `, [input.sessionId,input.studentId]);
      const row = published.rows[0];
      if (!row) return { kind: 'not_published' as const };
      if (teacher.role !== 'admin' && row.responsible_teacher_id !== teacher.id) return { kind: 'forbidden' as const };
      const operationKey = `teacher-award:${teacher.id}:${input.sessionId}:${input.studentId}:${input.requestId}`;
      const duplicate = await client.query<{ id: string }>(
        'SELECT id FROM metalab_gameflows_cafecoins_wallet_entries WHERE operation_key=$1', [operationKey]
      );
      if (duplicate.rows[0]) return { kind: 'duplicate' as const, id: duplicate.rows[0].id };
      const existing = await client.query<{ id: string }>(`
        SELECT id FROM metalab_gameflows_cafecoins_wallet_entries
        WHERE entry_type='teacher_award' AND source_session_id=$1 AND student_id=$2
        LIMIT 1
      `, [input.sessionId,input.studentId]);
      if (existing.rows[0]) return { kind: 'already_awarded' as const };
      const id = randomUUID();
      await client.query(`
        INSERT INTO metalab_gameflows_cafecoins_wallet_entries
          (id,student_id,amount,entry_type,description,operation_key,actor_teacher_id,class_id,source_session_id,metadata)
        VALUES($1,$2,$3,'teacher_award',$4,$5,$6,$7,$8,$9::jsonb)
      `, [id,input.studentId,input.amount,input.description,operationKey,teacher.id,row.class_id,input.sessionId,JSON.stringify({
        caseTitle: row.case_title,
        approvedXp: row.approved_xp,
        completedGates: row.completed_gates,
        rankPosition: row.rank_position,
        publishedAt: row.published_at
      })]);
      return { kind: 'created' as const, id };
    });
    if (result.kind === 'student_missing') return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404, headers });
    if (result.kind === 'not_published') return NextResponse.json({ error: 'Só resultados GameFlows publicados podem receber CaféCoins.' }, { status: 409, headers });
    if (result.kind === 'forbidden') return NextResponse.json({ error: 'O resultado está fora das turmas sob sua responsabilidade.' }, { status: 403, headers });
    if (result.kind === 'already_awarded') return NextResponse.json({ error: 'Este resultado já recebeu uma concessão de CaféCoins.' }, { status: 409, headers });
    return NextResponse.json({ ok: true, duplicate: result.kind === 'duplicate', entryId: result.id }, { status: result.kind === 'created' ? 201 : 200, headers });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'Informe um resultado publicado, um valor inteiro de 1 a 1.000.000 e uma justificativa.' }, { status: 400, headers });
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    console.error(`teacher.gameflows-cafecoins.award failed (${code})`);
    return NextResponse.json({ error: 'Não foi possível registrar as CaféCoins.' }, { status: 503, headers });
  }
}
