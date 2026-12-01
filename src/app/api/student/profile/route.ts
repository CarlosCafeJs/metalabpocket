import { NextRequest, NextResponse } from 'next/server';
import { findEnrolledStudentBySessionToken, getStudentProfile } from '@/server/repository';
import { createStudentProfileChangeRequest, getStudentLatestProfileChangeRequest } from '@/server/student-profile-requests';
import { readSessionToken } from '@/server/session';
import { readJson, sameOrigin } from '@/server/validation';
import { z } from 'zod';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const noStore={ 'Cache-Control':'no-store' };

export async function GET(request:NextRequest) {
  const token=readSessionToken(request);
  const student=token?await findEnrolledStudentBySessionToken(token):null;
  if(!student)return NextResponse.json({error:'Sua sessão expirou ou você ainda não está em uma turma.'},{status:401,headers:noStore});
  try {
    const [profile,pendingRequest]=await Promise.all([getStudentProfile(student.id),getStudentLatestProfileChangeRequest(student.id)]);
    return profile?NextResponse.json({profile,pendingRequest},{headers:noStore}):NextResponse.json({error:'Perfil não encontrado.'},{status:404,headers:noStore});
  } catch(error) {
    const code=error&&typeof error==='object'&&'code'in error?String(error.code):'UNEXPECTED';
    console.error(`student.profile.read failed (${code})`);
    return NextResponse.json({error:code==='42703'?'O perfil pessoal depende da migration 020.':code==='42P01'?'As solicitações de perfil dependem da migration 025.':'Não foi possível carregar seu perfil.'},{status:503,headers:noStore});
  }
}

export async function PATCH(request:NextRequest) {
  if(!sameOrigin(request))return NextResponse.json({error:'Origem não permitida.'},{status:403,headers:noStore});
  const token=readSessionToken(request);
  const student=token?await findEnrolledStudentBySessionToken(token):null;
  if(!student)return NextResponse.json({error:'Sua sessão expirou ou você ainda não está em uma turma.'},{status:401,headers:noStore});
  try {
    const parsed=z.object({
      fullName:z.string().trim().min(2).max(120).optional(),
      bio:z.string().trim().max(500).optional()
    }).strict().refine(value=>value.fullName!==undefined||value.bio!==undefined).parse(await readJson(request,4096));
    const result=await createStudentProfileChangeRequest(student.id,parsed);
    if(!result.ok)return NextResponse.json({error:result.reason==='no_changes'?'Não há alterações novas para enviar.':'Perfil não encontrado.'},{status:result.reason==='no_changes'?409:404,headers:noStore});
    return NextResponse.json({ok:true,requestId:result.id,status:'pending'},{status:202,headers:noStore});
  } catch(error) {
    if(error instanceof Response)return error;
    if(error instanceof z.ZodError)return NextResponse.json({error:'Informe um nome válido (2–120 caracteres) ou uma descrição de até 500 caracteres.'},{status:400,headers:noStore});
    const code=error&&typeof error==='object'&&'code'in error?String(error.code):'UNEXPECTED';
    console.error(`student.profile.update failed (${code})`);
    if(code==='23505')return NextResponse.json({error:'Você já tem uma alteração aguardando aprovação.'},{status:409,headers:noStore});
    return NextResponse.json({error:code==='42703'?'O perfil pessoal depende da migration 020.':code==='42P01'?'As solicitações de perfil dependem da migration 025.':'Não foi possível enviar a solicitação.'},{status:503,headers:noStore});
  }
}
