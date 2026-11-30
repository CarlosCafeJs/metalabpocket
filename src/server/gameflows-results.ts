import 'server-only';
import { getPool, transaction } from '@/server/db';
import type { GameFlowsActor } from '@/server/gameflows-cases';

const scope = (actor:GameFlowsActor) => actor.role==='teacher'?actor.id:null;

export async function adjustGameFlowResult(input:{sessionId:string;studentId:string;approvedXp:number;reason:string},actor:GameFlowsActor) {
  return transaction(async client=>{
    const found=await client.query<any>(`SELECT session.id,session.result_status,session.state,participant.student_id
      FROM gameflows_sessions session JOIN metalab_classes classroom ON classroom.id=session.class_id
      JOIN gameflows_participants participant ON participant.session_id=session.id AND participant.student_id=$2
      WHERE session.id=$1 AND ($3::uuid IS NULL OR session.teacher_id=$3 OR classroom.responsible_teacher_id=$3)
      FOR UPDATE OF session`,[input.sessionId,input.studentId,scope(actor)]);
    const row=found.rows[0];if(!row)return {kind:'not-found' as const};
    if(!['awaiting_review','revision_pending'].includes(row.result_status)||!['completed','ended'].includes(row.state))return {kind:'not-reviewable' as const};
    const pending=await client.query(`SELECT 1 FROM gameflows_attempts WHERE session_id=$1 AND student_id=$2 AND result_state IN ('pending_review','ambiguous') LIMIT 1`,[input.sessionId,input.studentId]);
    if(pending.rowCount)return {kind:'pending-answers' as const};
    const [previous,provisional]=await Promise.all([
      client.query<{new_xp:number}>(`SELECT new_xp FROM gameflows_result_adjustments WHERE session_id=$1 AND student_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,[input.sessionId,input.studentId]),
      client.query<{current_xp:number}>(`SELECT COALESCE(SUM(xp),0)::int AS current_xp FROM gameflows_xp_events WHERE session_id=$1 AND student_id=$2`,[input.sessionId,input.studentId])
    ]);
    const oldXp=Number(previous.rows[0]?.new_xp??provisional.rows[0]?.current_xp??0);
    if(!Number.isInteger(input.approvedXp)||input.approvedXp<0||input.approvedXp>2000||input.reason.trim().length<5)return {kind:'invalid-adjustment' as const};
    await client.query(`INSERT INTO gameflows_result_adjustments(session_id,student_id,previous_xp,new_xp,reason,actor_teacher_id) VALUES($1,$2,$3,$4,$5,$6)`,[input.sessionId,input.studentId,oldXp,input.approvedXp,input.reason.trim().slice(0,1000),actor.id]);
    await client.query(`INSERT INTO gameflows_session_events(session_id,actor_teacher_id,event_type,details) VALUES($1,$2,'result_adjusted',$3::jsonb)`,[input.sessionId,actor.id,JSON.stringify({studentId:input.studentId,previousXp:oldXp,newXp:input.approvedXp,reason:input.reason.trim().slice(0,1000)})]);
    return {kind:'adjusted' as const,previousXp:oldXp,newXp:input.approvedXp};
  });
}
export async function reopenGameFlowResults(input:{sessionId:string;reason:string},actor:GameFlowsActor) {
  return transaction(async client=>{
    const found=await client.query<any>(`SELECT session.id,session.result_status,session.state,session.result_version
      FROM gameflows_sessions session JOIN metalab_classes classroom ON classroom.id=session.class_id
      WHERE session.id=$1 AND ($2::uuid IS NULL OR session.teacher_id=$2 OR classroom.responsible_teacher_id=$2) FOR UPDATE OF session`,[input.sessionId,scope(actor)]);
    const row=found.rows[0];if(!row)return {kind:'not-found' as const};
    if(row.result_status!=='published'||!['completed','ended'].includes(row.state))return {kind:'not-reopenable' as const};
    if(input.reason.trim().length<5)return {kind:'invalid-reason' as const};
    await client.query(`INSERT INTO gameflows_result_revisions(session_id,previous_version,reason,actor_teacher_id) VALUES($1,$2,$3,$4)`,[input.sessionId,row.result_version,input.reason.trim().slice(0,1000),actor.id]);
    await client.query(`UPDATE gameflows_sessions SET result_status='revision_pending',updated_at=NOW() WHERE id=$1`,[input.sessionId]);
    await client.query(`INSERT INTO gameflows_session_events(session_id,actor_teacher_id,event_type,details) VALUES($1,$2,'results_reopened',$3::jsonb)`,[input.sessionId,actor.id,JSON.stringify({previousVersion:row.result_version,reason:input.reason.trim().slice(0,1000)})]);
    return {kind:'reopened' as const,previousVersion:Number(row.result_version)};
  });
}

export async function publishGameFlowResults(sessionId:string,actor:GameFlowsActor) {
  return transaction(async client=>{
    const selected=await client.query<any>(`SELECT session.id,session.case_id,session.class_id,session.state,session.result_status,session.result_version
      FROM gameflows_sessions session JOIN metalab_classes classroom ON classroom.id=session.class_id
      WHERE session.id=$1 AND ($2::uuid IS NULL OR session.teacher_id=$2 OR classroom.responsible_teacher_id=$2) FOR UPDATE OF session`,[sessionId,scope(actor)]);
    const session=selected.rows[0];if(!session)return {kind:'not-found' as const};
    if(session.result_status==='published')return {kind:'published' as const,alreadyPublished:true};
    if(!['awaiting_review','revision_pending'].includes(session.result_status)||!['completed','ended'].includes(session.state))return {kind:'not-reviewable' as const};
    const pending=await client.query(`SELECT 1 FROM gameflows_attempts WHERE session_id=$1 AND result_state IN ('pending_review','ambiguous') LIMIT 1`,[sessionId]);
    if(pending.rowCount)return {kind:'pending-answers' as const};
    const rows=await client.query<any>(`SELECT participant.student_id AS "studentId",student.full_name AS "fullName",
      COALESCE((SELECT SUM(xp.xp)::int FROM gameflows_xp_events xp WHERE xp.session_id=$1 AND xp.student_id=participant.student_id),0)::int AS "provisionalXp",
      (SELECT COUNT(*)::int FROM gameflows_gate_progress progress WHERE progress.session_id=$1 AND progress.student_id=participant.student_id AND progress.state='completed')::int AS "completedGates",
      (SELECT adjustment.new_xp FROM gameflows_result_adjustments adjustment WHERE adjustment.session_id=$1 AND adjustment.student_id=participant.student_id ORDER BY adjustment.created_at DESC,adjustment.id DESC LIMIT 1) AS "adjustedXp"
      FROM gameflows_participants participant JOIN metalab_students student ON student.id=participant.student_id
      WHERE participant.session_id=$1`,[sessionId]);
    if(!rows.rowCount)return {kind:'empty-roster' as const};
    const version=Number(session.result_version||0)+1;if(version>99)return {kind:'version-limit' as const};
    const ordered=[...rows.rows].sort((a,b)=>Number(b.adjustedXp??b.provisionalXp)-Number(a.adjustedXp??a.provisionalXp)||Number(b.completedGates)-Number(a.completedGates)||String(a.fullName).localeCompare(String(b.fullName),'pt-BR'));
    const publishedRows=[];
    for(const [index,row] of ordered.entries()){
      const approvedXp=Number(row.adjustedXp??row.provisionalXp),rankPosition=index+1;
      publishedRows.push({studentId:row.studentId,approvedXp,completedGates:Number(row.completedGates),rankPosition});
      await client.query(`INSERT INTO gameflows_session_results(session_id,student_id,approved_xp,completed_gates,rank_position,published_by)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(session_id,student_id) DO UPDATE SET approved_xp=EXCLUDED.approved_xp,completed_gates=EXCLUDED.completed_gates,rank_position=EXCLUDED.rank_position,published_by=EXCLUDED.published_by,published_at=NOW()`,[sessionId,row.studentId,approvedXp,row.completedGates,rankPosition,actor.id]);
    }
    const revision=await client.query<{reason:string}>(`SELECT reason FROM gameflows_result_revisions WHERE session_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`,[sessionId]);
    const publicationReason=revision.rows[0]?.reason||'Publicação inicial.';
    await client.query(`INSERT INTO gameflows_result_publications(session_id,version,reason,results,published_by) VALUES($1,$2,$3,$4::jsonb,$5)`,[sessionId,version,publicationReason,JSON.stringify(publishedRows),actor.id]);
    await client.query(`UPDATE gameflows_sessions SET result_status='published',result_version=$2,updated_at=NOW() WHERE id=$1`,[sessionId,version]);
    await client.query(`INSERT INTO gameflows_session_events(session_id,actor_teacher_id,event_type,details) VALUES($1,$2,'results_published',$3::jsonb)`,[sessionId,actor.id,JSON.stringify({participantCount:rows.rowCount,version,reason:publicationReason})]);
    return {kind:'published' as const,alreadyPublished:false,participantCount:rows.rowCount};
  });
}
