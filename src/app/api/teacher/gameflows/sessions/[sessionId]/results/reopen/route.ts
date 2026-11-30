import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {getTeacherAccountSession} from '@/server/teacher-accounts';
import {reopenGameFlowResults} from '@/server/gameflows-results';
import {readJson,sameOrigin} from '@/server/validation';

export const runtime='nodejs';export const dynamic='force-dynamic';const noStore={'Cache-Control':'no-store'};
type Context={params:Promise<{sessionId:string}>};
export async function POST(request:NextRequest,context:Context){
  if(!sameOrigin(request))return NextResponse.json({error:'Origem não permitida.'},{status:403,headers:noStore});
  const actor=await getTeacherAccountSession(request).catch(()=>null);if(!actor)return NextResponse.json({error:'Sessão docente necessária.'},{status:401,headers:noStore});
  const id=z.string().uuid().safeParse((await context.params).sessionId);if(!id.success)return NextResponse.json({error:'Sala não encontrada.'},{status:404,headers:noStore});
  try{const input=z.object({reason:z.string().trim().min(5).max(1000)}).strict().parse(await readJson(request,2048));const result=await reopenGameFlowResults({sessionId:id.data,...input},{id:actor.id,role:actor.role});
    if(result.kind==='not-found')return NextResponse.json({error:'Sala fora do seu escopo.'},{status:404,headers:noStore});
    if(result.kind==='not-reopenable')return NextResponse.json({error:'Somente resultados publicados podem ser reabertos.'},{status:409,headers:noStore});
    if(result.kind==='invalid-reason')return NextResponse.json({error:'Informe uma justificativa.'},{status:400,headers:noStore});
    return NextResponse.json({reopened:true,previousVersion:result.previousVersion},{headers:noStore});
  }catch(error){if(error instanceof Response)return new Response(error.body,{status:error.status,headers:new Headers([...error.headers,...Object.entries(noStore)])});if(error instanceof z.ZodError)return NextResponse.json({error:'Informe uma justificativa com pelo menos cinco caracteres.'},{status:400,headers:noStore});const code=error&&typeof error==='object'&&'code'in error?String(error.code):'UNEXPECTED';console.error(`teacher.gameflows.results.reopen failed (${code})`);return NextResponse.json({error:'Não foi possível reabrir os resultados.'},{status:503,headers:noStore});}
}
