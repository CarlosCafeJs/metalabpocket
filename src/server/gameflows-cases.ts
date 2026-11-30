import 'server-only';
import { randomUUID } from 'node:crypto';
import { gameFlowCaseInputSchema, gameFlowCipherPublicPayload, gameFlowGateInputSchema, type GameFlowCaseInput } from '@/domain/gameflows';
import { getPool, transaction } from '@/server/db';

export type GameFlowsActor = { id: string; role: 'teacher' | 'admin' };
const gateTypeToConfig = (gate: GameFlowCaseInput['gates'][number]) => {
  const cipher=gate.type==='cipher'&&gate.cipherKey?.length?gameFlowCipherPublicPayload(gate.answers?.[0]||'',gate.cipherKey,gate.cipherClues||[]):null;
  return {
    publicPayload: { items: gate.items, options: gate.options, narrative: gate.narrative, prompt: gate.prompt,...(cipher||{}) },
    privatePayload: { answers: gate.answers, acceptedAnswers: gate.acceptedAnswers, answerOrder: gate.answerOrder || 'fixed', partialCredit: gate.partialCredit || false, requireAll: gate.requireAll ?? true, hint: gate.hint, explanation: gate.explanation,cafePlusHint:gate.cafePlusHint||'',...(gate.type==='cipher'&&gate.cipherKey?.length?{cipherKey:gate.cipherKey,hints:gate.hints||[]}: {}) }
  };
};

export async function listGameFlowCases(actor: GameFlowsActor) {
  const result = await getPool().query(`
    SELECT game.id,game.title,game.description,game.status,game.updated_at AS "updatedAt",
      COUNT(DISTINCT publication.class_id)::int AS "publishedClasses",
      COUNT(DISTINCT gate.id)::int AS "gateCount"
    FROM gameflows_cases game
    LEFT JOIN gameflows_case_classes publication ON publication.case_id=game.id
    LEFT JOIN gameflows_gates gate ON gate.case_id=game.id
    WHERE ($1::uuid IS NULL OR game.created_by=$1)
    GROUP BY game.id
    ORDER BY game.updated_at DESC
  `, [actor.role === 'teacher' ? actor.id : null]);
  return result.rows;
}

export async function getGameFlowCaseForTeacher(caseId: string, actor: GameFlowsActor) {
  const caseResult = await getPool().query(`
    SELECT id,title,description,opening_story AS "openingStory",investigation_objective AS objective,
      weekly_content AS "weeklyContent",closing_message AS "closingMessage",status,version
    FROM gameflows_cases WHERE id=$1 AND ($2::uuid IS NULL OR created_by=$2)
  `, [caseId, actor.role === 'teacher' ? actor.id : null]);
  if (!caseResult.rows[0]) return null;
  const [gates, publications] = await Promise.all([
    getPool().query(`SELECT gate.id,gate.position,gate.gate_type AS type,gate.title,gate.narrative,gate.prompt,gate.public_payload AS "publicPayload",gate.private_payload AS "privatePayload",gate.hint_text AS hint,gate.explanation,gate.max_xp AS "maxXp",COALESCE((SELECT difficulty FROM gameflows_gate_variants WHERE gate_id=gate.id AND label='Base'),'medium') AS difficulty FROM gameflows_gates gate WHERE gate.case_id=$1 ORDER BY gate.position`, [caseId]),
    getPool().query(`SELECT class_id AS "classId",classroom.name AS "className" FROM gameflows_case_classes publication JOIN metalab_classes classroom ON classroom.id=publication.class_id WHERE case_id=$1 ORDER BY classroom.name`, [caseId])
  ]);
  const variants = await getPool().query(`SELECT gate_id AS "gateId",label,difficulty,public_payload AS "publicPayload",private_payload AS "privatePayload" FROM gameflows_gate_variants WHERE gate_id=ANY($1::uuid[]) AND label<>'Base' ORDER BY label`, [gates.rows.map((gate:any)=>gate.id)]);
  return { ...caseResult.rows[0], gates: gates.rows.map((gate:any)=>({...gate, variants:variants.rows.filter((variant:any)=>variant.gateId===gate.id).map((variant:any)=>({label:variant.label,difficulty:variant.difficulty,...variant.publicPayload,...variant.privatePayload}))})), publications: publications.rows };
}

export async function saveGameFlowCase(input: unknown, actor: GameFlowsActor, caseId?: string) {
  const parsed = gameFlowCaseInputSchema.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' as const, issues: parsed.error.issues };
  const definition = parsed.data;
  return transaction(async client => {
    let id = caseId || randomUUID();
    if (caseId) {
      const current = await client.query<{ status: string }>(`
        SELECT game.status FROM gameflows_cases game
        WHERE game.id=$1 AND ($2::uuid IS NULL OR game.created_by=$2) FOR UPDATE
      `, [caseId, actor.role === 'teacher' ? actor.id : null]);
      if (!current.rows[0]) return { kind: 'not-found' as const };
      if (current.rows[0].status !== 'draft') return { kind: 'not-editable' as const };
      const sessions = await client.query('SELECT 1 FROM gameflows_sessions WHERE case_id=$1 LIMIT 1', [caseId]);
      if (sessions.rowCount) return { kind: 'has-sessions' as const };
      await client.query(`UPDATE gameflows_cases SET title=$2,description=$3,opening_story=$4,investigation_objective=$5,weekly_content=$6,closing_message=$7,version=version+1,updated_at=NOW() WHERE id=$1`,
        [caseId,definition.title,definition.description,definition.openingStory,definition.objective,definition.weeklyContent,definition.closingMessage]);
      await client.query('DELETE FROM gameflows_gate_variants WHERE gate_id IN (SELECT id FROM gameflows_gates WHERE case_id=$1)', [caseId]);
      await client.query('DELETE FROM gameflows_gates WHERE case_id=$1', [caseId]);
    } else {
      await client.query(`INSERT INTO gameflows_cases(id,created_by,title,description,opening_story,investigation_objective,weekly_content,closing_message) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id,actor.id,definition.title,definition.description,definition.openingStory,definition.objective,definition.weeklyContent,definition.closingMessage]);
    }
    for (const [index,gate] of definition.gates.entries()) {
      const { publicPayload, privatePayload } = gateTypeToConfig(gate);
      const gateId=randomUUID();
      await client.query(`
        INSERT INTO gameflows_gates(id,case_id,position,gate_type,title,narrative,prompt,public_payload,private_payload,hint_text,explanation,max_xp,requires_all_participants)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)
      `, [gateId,id,index+1,gate.type,gate.title,gate.narrative,gate.prompt,JSON.stringify(publicPayload),JSON.stringify(privatePayload),gate.hint,gate.explanation,gate.maxXp,gate.type==='collective_fragments']);
      await client.query(`INSERT INTO gameflows_gate_variants(id,gate_id,label,difficulty,public_payload,private_payload) VALUES($1,$2,'Base',$3,$4::jsonb,$5::jsonb)`,[randomUUID(),gateId,gate.difficulty||'medium',JSON.stringify(publicPayload),JSON.stringify(privatePayload)]);
      for(const variant of gate.variants||[]){
        const variantCipher=gate.type==='cipher'&&variant.cipherKey?.length?gameFlowCipherPublicPayload(variant.answers?.[0]||'',variant.cipherKey,variant.cipherClues||[]):null;
        const variantPublic={items:variant.items,options:variant.options,narrative:variant.narrative,prompt:variant.prompt,...(variantCipher||{})};
        const variantPrivate={answers:variant.answers,acceptedAnswers:variant.acceptedAnswers,answerOrder:gate.answerOrder||'fixed',partialCredit:gate.partialCredit||false,requireAll:gate.requireAll??true,hint:variant.hint,explanation:variant.explanation,cafePlusHint:variant.cafePlusHint||'',...(gate.type==='cipher'&&variant.cipherKey?.length?{cipherKey:variant.cipherKey,hints:variant.hints||[]}: {})};
        await client.query(`INSERT INTO gameflows_gate_variants(id,gate_id,label,difficulty,public_payload,private_payload) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb)`,[randomUUID(),gateId,variant.label,variant.difficulty||'medium',JSON.stringify(variantPublic),JSON.stringify(variantPrivate)]);
      }
      for(const [evidenceIndex,item] of gate.items.entries())await client.query(`INSERT INTO gameflows_evidence(id,case_id,gate_id,title,body,reveal_after_position,position) VALUES($1,$2,$3,$4,$5,$6,$7)`,[randomUUID(),id,gateId,`Pista ${evidenceIndex+1}`,item,index+1,evidenceIndex+1]);
    }
    return { kind: 'saved' as const, id };
  });
}

export async function publishGameFlowCase(caseId: string, classIds: string[], actor: GameFlowsActor) {
  if (!classIds.length || classIds.length > 100) return { kind: 'invalid-classes' as const };
  return transaction(async client => {
    const selected = await client.query<{ id:string; status:string }>(`
      SELECT id,status FROM gameflows_cases WHERE id=$1 AND ($2::uuid IS NULL OR created_by=$2) FOR UPDATE
    `,[caseId,actor.role==='teacher'?actor.id:null]);
    if (!selected.rows[0]) return { kind:'not-found' as const };
    const gates = await client.query<any>(
      `SELECT gate.id,gate.position,gate.gate_type,gate.title,gate.narrative,gate.prompt,gate.public_payload,gate.private_payload,gate.hint_text,gate.explanation,gate.max_xp,base.difficulty
       FROM gameflows_gates gate LEFT JOIN gameflows_gate_variants base ON base.gate_id=gate.id AND base.label='Base' WHERE gate.case_id=$1 ORDER BY gate.position`,[caseId]);
    if (gates.rows.length < 5 || gates.rows.length > 10 || gates.rows.some((gate,index)=>gate.position!==index+1 || !gate.title.trim() || !gate.prompt.trim())) return { kind:'incomplete' as const };
    const variants = await client.query<any>(`SELECT gate_id,label,difficulty,public_payload,private_payload FROM gameflows_gate_variants WHERE gate_id=ANY($1::uuid[]) AND label<>'Base' ORDER BY gate_id,label`,[gates.rows.map((gate:any)=>gate.id)]);
    for (const gate of gates.rows) {
      const gateVariants=variants.rows.filter((variant:any)=>variant.gate_id===gate.id).map((variant:any)=>({label:variant.label,difficulty:variant.difficulty,narrative:variant.public_payload?.narrative||'',prompt:variant.public_payload?.prompt||gate.prompt,items:Array.isArray(variant.public_payload?.items)?variant.public_payload.items:[],options:Array.isArray(variant.public_payload?.options)?variant.public_payload.options:[],answers:Array.isArray(variant.private_payload?.answers)?variant.private_payload.answers:[],acceptedAnswers:variant.private_payload?.acceptedAnswers,cipherKey:Array.isArray(variant.private_payload?.cipherKey)?variant.private_payload.cipherKey:[],cipherClues:Array.isArray(variant.public_payload?.cipherClues)?variant.public_payload.cipherClues:[],hints:Array.isArray(variant.private_payload?.hints)?variant.private_payload.hints:[],cafePlusHint:variant.private_payload?.cafePlusHint||'',hint:variant.private_payload?.hint||'',explanation:variant.private_payload?.explanation||''}));
      const valid=gameFlowGateInputSchema.safeParse({type:gate.gate_type,title:gate.title,narrative:gate.narrative,prompt:gate.prompt,
        items:Array.isArray(gate.public_payload?.items)?gate.public_payload.items:[],options:Array.isArray(gate.public_payload?.options)?gate.public_payload.options:[],
        answers:Array.isArray(gate.private_payload?.answers)?gate.private_payload.answers:[],acceptedAnswers:gate.private_payload?.acceptedAnswers,answerOrder:gate.private_payload?.answerOrder||'fixed',partialCredit:gate.private_payload?.partialCredit||false,requireAll:gate.private_payload?.requireAll??true,
        cipherKey:Array.isArray(gate.private_payload?.cipherKey)?gate.private_payload.cipherKey:[],cipherClues:Array.isArray(gate.public_payload?.cipherClues)?gate.public_payload.cipherClues:[],hints:Array.isArray(gate.private_payload?.hints)?gate.private_payload.hints:[],cafePlusHint:gate.private_payload?.cafePlusHint||'',variants:gateVariants,difficulty:gate.difficulty||'medium',hint:gate.hint_text,explanation:gate.explanation,maxXp:Number(gate.max_xp)});
      if(!valid.success)return {kind:'incomplete' as const};
    }
    const classes = await client.query<{id:string}>(`
      SELECT id FROM metalab_classes WHERE id=ANY($1::uuid[])
        AND ($2::uuid IS NULL OR responsible_teacher_id=$2) FOR SHARE
    `,[classIds,actor.role==='teacher'?actor.id:null]);
    if (classes.rowCount!==new Set(classIds).size) return {kind:'class-out-of-scope' as const};
    for (const classId of classIds) await client.query(`
      INSERT INTO gameflows_case_classes(case_id,class_id,published_by) VALUES($1,$2,$3)
      ON CONFLICT(case_id,class_id) DO UPDATE SET published_by=EXCLUDED.published_by,published_at=NOW()
    `,[caseId,classId,actor.id]);
    await client.query(`UPDATE gameflows_cases SET status='published',updated_at=NOW() WHERE id=$1`,[caseId]);
    return {kind:'published' as const, classCount:new Set(classIds).size};
  });
}

export function validateSavedGateConfiguration(value: unknown) {
  return gameFlowGateInputSchema.safeParse(value);
}
