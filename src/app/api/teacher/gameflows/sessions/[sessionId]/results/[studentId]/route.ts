import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {getTeacherAccountSession} from '@/server/teacher-accounts';
import {adjustGameFlowResult} from '@/server/gameflows-results';
import {readJson,sameOrigin} from '@/server/validation';

export const runtime='nodejs';export const dynamic='force-dynamic';const noStore={'Cache-Control':'no-store'};
type Context={params:Promise<{sessionId:string;studentId:string}>};
export async function PATCH(request:NextRequest,context:Context){
  if(!sameOrigin(request))return NextResponse.json({error:'Origem não permitida.'},{status:403,headers:noStore});
  const actor=await getTeacherAccountSession(request).catch(()=>null);if(!actor)return NextResponse.json({error:'Sessão docente necessária.'},{status:401,headers:noStore});
  const params=await context.params;if(!z.string().uuid().safeParse(params.sessionId).success||!z.string().uuid().safeParse(params.studentId).success)return NextResponse.json({error:'Resultado não encontrado.'},{status:404,headers:noStore});
  try{const body=z.object({approvedXp:z.number().int().min(0).max(2000),reason:z.string().trim().min(5).max(1000)}).strict().parse(await readJson(request,2048));
    const result=await adjustGameFlowResult({...body,sessionId:params.sessionId,studentId:params.studentId},{id:actor.id,role:actor.role});
    if(result.kind==='not-found')return NextResponse.json({error:'Participante fora do seu escopo.'},{status:404,headers:noStore});
    if(result.kind==='not-reviewable')return NextResponse.json({error:'A operação não está aguardando revisão.'},{status:409,headers:noStore});
    if(result.kind==='pending-answers')return NextResponse.json({error:'Revise as respostas abertas deste aluno antes de ajustar o total.'},{status:409,headers:noStore});
    if(result.kind==='invalid-adjustment')return NextResponse.json({error:'Informe uma pontuação e justificativa válidas.'},{status:400,headers:noStore});
    return NextResponse.json({adjusted:true,previousXp:result.previousXp,newXp:result.newXp},{headers:noStore});
  }catch(error){if(error instanceof Response)return new Response(error.body,{status:error.status,headers:new Headers([...error.headers,...Object.entries(noStore)])});if(error instanceof z.ZodError)return NextResponse.json({error:'Informe uma pontuação e justificativa válidas.'},{status:400,headers:noStore});const code=error&&typeof error==='object'&&'code'in error?String(error.code):'UNEXPECTED';console.error(`teacher.gameflows.results.adjust failed (${code})`);return NextResponse.json({error:'Não foi possível ajustar o resultado.'},{status:503,headers:noStore});}
}
