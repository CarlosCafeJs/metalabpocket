import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {getTeacherAccountSession} from '@/server/teacher-accounts';
import {publishGameFlowResults} from '@/server/gameflows-results';
import {sameOrigin} from '@/server/validation';

export const runtime='nodejs';export const dynamic='force-dynamic';const noStore={'Cache-Control':'no-store'};
type Context={params:Promise<{sessionId:string}>};
export async function POST(request:NextRequest,context:Context){
  if(!sameOrigin(request))return NextResponse.json({error:'Origem não permitida.'},{status:403,headers:noStore});
  const actor=await getTeacherAccountSession(request).catch(()=>null);if(!actor)return NextResponse.json({error:'Sessão docente necessária.'},{status:401,headers:noStore});
  const id=z.string().uuid().safeParse((await context.params).sessionId);if(!id.success)return NextResponse.json({error:'Sala não encontrada.'},{status:404,headers:noStore});
  try{const result=await publishGameFlowResults(id.data,{id:actor.id,role:actor.role});
    if(result.kind==='not-found')return NextResponse.json({error:'Sala fora do seu escopo.'},{status:404,headers:noStore});
    if(result.kind==='not-reviewable')return NextResponse.json({error:'Esta operação ainda não pode ser publicada.'},{status:409,headers:noStore});
    if(result.kind==='pending-answers')return NextResponse.json({error:'Revise todas as respostas abertas antes de publicar.'},{status:409,headers:noStore});
    if(result.kind==='empty-roster')return NextResponse.json({error:'A operação não tem participantes.'},{status:409,headers:noStore});
    if(result.kind==='version-limit')return NextResponse.json({error:'Esta sessão atingiu o limite de versões publicadas.'},{status:409,headers:noStore});
    return NextResponse.json({published:true,alreadyPublished:result.alreadyPublished,participantCount:'participantCount'in result?result.participantCount:undefined},{headers:noStore});
  }catch(error){const code=error&&typeof error==='object'&&'code'in error?String(error.code):'UNEXPECTED';console.error(`teacher.gameflows.results.publish failed (${code})`);return NextResponse.json({error:'Não foi possível publicar os resultados.'},{status:503,headers:noStore});}
}
