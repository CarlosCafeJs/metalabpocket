import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { rewardForEligibleInteraction, rewardForValidPost } from '@/domain/instalab-economy';
import { getPool, transaction } from '@/server/db';
import { createSessionMaterial, hashSessionToken, isSessionToken } from '@/server/session';
import { hashStudentCpf, verifyStudentPassword } from '@/server/student-credentials';
import { temporaryStudentCredentialStatus } from '@/server/student-passwords';

export type StudentSummary = {
  id: string;
  displayName: string;
  createdAt: string;
  cpfStatus?: 'complete' | 'pending' | 'expired' | 'unknown';
  cpfExpiresAt?: string | null;
  cpfSecondsRemaining?: number | null;
};

export type TeacherStudentSummary = {
  id: string;
  fullName: string;
  email: string;
  birthDate: string;
  createdAt: string;
  businessName: string | null;
  businessSegment?: string | null;
  businessDescription?: string | null;
  mainOffering?: string | null;
  targetAudience?: string | null;
  differentiator?: string | null;
  completedMissions: number;
  totalMissions: number;
  lastActivity: string;
  classId: string | null;
  className: string | null;
};

export type TeacherClass = { id: string; name: string; joinCode: string; studentCount: number; responsibleTeacherId: string | null };
export type StudentClass = { id: string; name: string; joinCode: string; responsibleTeacherName?: string | null };
export type InstalabComment = { id: string; studentId: string | null; authorName: string; authorBusinessName: string | null; hasAvatar: boolean; authorRole: 'student' | 'teacher'; body: string; createdAt: string };
export type InstalabPost = {
  id: string; studentId: string; authorName: string; businessName: string; businessSegment: string; businessDescription: string; hasAvatar: boolean; classId: string; className?: string; body: string;
  imageName: string | null; imageMimeType: string | null; imageSizeBytes: number | null;
  createdAt: string; likeCount: number; likedByMe: boolean; isMine: boolean; comments: InstalabComment[];
  teacherRatingAverage: number | null; teacherRatingCount: number; teacherStars: number | null;
};

export type StudentDeliverySummary = {
  id: string;
  activityName: string;
  description: string;
  classDate: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  textContent?: string | null;
  missionId?: string | null;
  missionTitle?: string | null;
  createdAt: string;
  quickMissionId?: string | null;
  quickMissionTitle?: string | null;
};

export type StudentDeliveryFile = StudentDeliverySummary & { fileData: Buffer };

export type BusinessInput = {
  name: string;
  segment: string;
  description: string;
  mainOffering: string;
  targetAudience: string;
  differentiator: string;
  primaryColor: string;
};

export type BusinessRecord = BusinessInput & {
  id: string;
  updatedAt: string;
};

export type MissionStatus = 'in_progress' | 'completed';

export type MissionAttempt = {
  missionId: string;
  status: MissionStatus;
  answer: unknown;
  evidence: Record<string, string | number | boolean>;
  feedback: string;
  attemptCount: number;
  updatedAt: string;
  completedAt: string | null;
};

type StudentRow = {
  id: string;
  full_name: string;
  created_at: Date | string;
  photo_sharing_consent: boolean;
  cpf_status?: 'complete' | 'pending' | 'expired' | 'unknown';
  cpf_pending_expires_at?: Date | string | null;
  cpf_seconds_remaining?: number | string | null;
};

type BusinessRow = {
  id: string;
  name: string;
  segment: string;
  description: string;
  main_offering: string;
  target_audience: string;
  differentiator: string;
  primary_color: string;
  updated_at: Date | string;
};

type MissionRow = {
  mission_id: string;
  status: MissionStatus;
  answer: unknown;
  evidence: Record<string, string | number | boolean>;
  feedback: string;
  attempt_count: number;
  updated_at: Date | string;
  completed_at: Date | string | null;
};

type DeliveryRow = {
  id: string; activity_name: string; description: string; class_date: Date | string | null;
  file_name: string | null; mime_type: string | null; size_bytes: number | null; file_data?: Buffer; created_at: Date | string;
  quick_mission_id?: string | null; quick_mission_title?: string | null; text_content?: string | null; mission_id?: string | null; mission_title?: string | null;
};

export type QuickMission = {
  id: string; title: string; description: string; request: string; estimatedMinutes: number;
  dueAt: string | null; isActive: boolean; createdAt: string; submissionCount?: number; isExpired?: boolean;
};

export type ClassroomTaskType = 'text' | 'short_answer' | 'multiple_choice' | 'checkboxes' | 'dropdown' | 'linear_scale' | 'date' | 'complete';
export type ClassroomTask = { id: string; prompt: string; description: string; type: ClassroomTaskType; required: boolean; settings: Record<string, unknown>; options: Array<{ value: string; label: string }>; position: number; isPublished: boolean; submissionCount?: number; submissions?: Array<{ id: string; studentId: string; studentName?: string; answer: unknown; submittedAt: string }> };
export type ClassroomMission = { id: string; moduleId: string; title: string; objective: string; description: string; position: number; isPublished: boolean; tasks: ClassroomTask[] };
export type ClassroomModule = { id: string; title: string; description: string; position: number; isPublished: boolean; classId: string | null; className: string | null; missions: ClassroomMission[] };

export type QuickModule = { id: string; title: string; description: string; position: number; isPublished: boolean; missions: Array<QuickMission & { submitted?: boolean }> };

type QuickMissionRow = { id: string; title: string; description: string; request: string; estimated_minutes: number; due_at: Date | string | null; is_active: boolean; created_at: Date | string; submission_count?: number | string };
const mapQuickMission = (row: QuickMissionRow): QuickMission => ({
  id: row.id, title: row.title, description: row.description, request: row.request,
  estimatedMinutes: row.estimated_minutes, dueAt: row.due_at ? toIso(row.due_at) : null,
  isActive: row.is_active, createdAt: toIso(row.created_at),
  ...(row.submission_count === undefined ? {} : { submissionCount: Number(row.submission_count) })
});

const toIso = (value: Date | string) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const displayName = (fullName: string) => fullName.trim().split(/\s+/u)[0] || 'estudante';

function mapStudent(row: StudentRow): StudentSummary {
  const seconds = row.cpf_seconds_remaining === null || row.cpf_seconds_remaining === undefined
    ? null
    : Number(row.cpf_seconds_remaining);
  return {
    id: row.id,
    displayName: displayName(row.full_name),
    createdAt: toIso(row.created_at),
    cpfStatus: row.cpf_status ?? 'unknown',
    cpfExpiresAt: row.cpf_pending_expires_at ? toIso(row.cpf_pending_expires_at) : null,
    cpfSecondsRemaining: seconds !== null && Number.isFinite(seconds) ? seconds : null
  };
}

function mapBusiness(row: BusinessRow): BusinessRecord {
  return {
    id: row.id,
    name: row.name,
    segment: row.segment,
    description: row.description,
    mainOffering: row.main_offering,
    targetAudience: row.target_audience,
    differentiator: row.differentiator,
    primaryColor: row.primary_color,
    updatedAt: toIso(row.updated_at)
  };
}

function mapMission(row: MissionRow): MissionAttempt {
  return {
    missionId: row.mission_id,
    status: row.status,
    answer: row.answer,
    evidence: row.evidence || {},
    feedback: row.feedback,
    attemptCount: row.attempt_count,
    updatedAt: toIso(row.updated_at),
    completedAt: row.completed_at ? toIso(row.completed_at) : null
  };
}

function mapDelivery(row: DeliveryRow): StudentDeliverySummary {
  return { id: row.id, activityName: row.activity_name, description: row.description,
    classDate: row.class_date ? String(row.class_date).slice(0, 10) : null, fileName: row.file_name,
    mimeType: row.mime_type, sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
    textContent: row.text_content ?? null, missionId: row.mission_id ?? null, missionTitle: row.mission_title ?? null, createdAt: toIso(row.created_at),
    quickMissionId: row.quick_mission_id ?? null, quickMissionTitle: row.quick_mission_title ?? null };
}

export async function createStudentDelivery(input: {
  studentId: string; activityName: string; description: string; missionId?: string | null;
  textContent?: string | null; fileName?: string | null; mimeType?: string | null; fileData?: Buffer | null;
}) {
  return transaction(async client => {
    await client.query("SELECT set_config('metalab.actor_role','student',true)");
    const result = await client.query<DeliveryRow>(`
      INSERT INTO metalab_student_deliveries
        (id,student_id,activity_name,description,class_date,file_name,mime_type,size_bytes,file_data,text_content,class_id,mission_id,quick_mission_id)
      SELECT $1,student.id,COALESCE(mission.title,$3),$4,NULL,$5,$6,$7,$8,$9,assignment.class_id,mission.id,NULL
      FROM metalab_students student
      JOIN metalab_student_class_assignments assignment ON assignment.student_id=student.id
      LEFT JOIN metalab_teacher_missions mission ON mission.id=$10::uuid
      LEFT JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.class_id=assignment.class_id AND module.is_published=TRUE
      WHERE student.id=$2 AND student.archived_at IS NULL
        AND ($10::uuid IS NULL OR (mission.id IS NOT NULL AND module.id IS NOT NULL))
      RETURNING id,activity_name,description,class_date,file_name,mime_type,size_bytes,created_at,text_content,mission_id
    `, [randomUUID(), input.studentId, input.activityName, input.description, input.fileName ?? null,
      input.mimeType ?? null, input.fileData?.byteLength ?? null, input.fileData ?? null,
      input.textContent?.trim() || null, input.missionId ?? null]);
    if (!result.rows[0]) throw new Error(input.missionId ? 'CLASSROOM_MISSION_UNAVAILABLE' : 'STUDENT_NOT_ENROLLED');
    return mapDelivery(result.rows[0]);
  });
}

export async function listStudentDeliveries(studentId: string, responsibleTeacherId?: string) {
  const result = await getPool().query<DeliveryRow>(`
    SELECT delivery.id, delivery.activity_name, delivery.description, delivery.class_date, delivery.file_name, delivery.mime_type, delivery.size_bytes, delivery.created_at,
           delivery.quick_mission_id, quick.title AS quick_mission_title, delivery.text_content, delivery.mission_id, teacher_mission.title AS mission_title
    FROM metalab_student_deliveries delivery
    LEFT JOIN metalab_quick_missions quick ON quick.id = delivery.quick_mission_id
    LEFT JOIN metalab_teacher_missions teacher_mission ON teacher_mission.id=delivery.mission_id
    WHERE delivery.student_id = $1 AND ($2::uuid IS NULL OR EXISTS (
      SELECT 1 FROM metalab_classes class WHERE class.responsible_teacher_id=$2
        AND class.id=COALESCE(delivery.class_id,(SELECT history.class_id FROM metalab_student_class_history history WHERE history.student_id=delivery.student_id AND history.started_at<=delivery.created_at AND (history.ended_at IS NULL OR history.ended_at>delivery.created_at) ORDER BY history.started_at DESC LIMIT 1))
    )) ORDER BY delivery.created_at DESC
  `, [studentId,responsibleTeacherId??null]);
  return result.rows.map(mapDelivery);
}

export async function listStudentClassroomResponses(studentId:string) {
  const result=await getPool().query<{id:string;title:string;created_at:Date|string;content:string}>(`
    SELECT submission.response_id AS id,mission.title,MAX(submission.submitted_at) AS created_at,
      string_agg(task.prompt || E'\\n' || COALESCE(submission.answer #>> '{}',submission.answer::text),E'\\n\\n' ORDER BY submission.submitted_at) AS content
    FROM metalab_teacher_task_submissions submission
    JOIN metalab_teacher_tasks task ON task.id=submission.task_id
    JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
    JOIN metalab_teacher_modules module ON module.id=mission.module_id
    JOIN metalab_student_class_assignments assignment ON assignment.student_id=submission.student_id AND assignment.class_id=module.class_id
    WHERE submission.student_id=$1 AND submission.response_id IS NOT NULL
    GROUP BY submission.response_id,mission.title ORDER BY MAX(submission.submitted_at) DESC LIMIT 100
  `,[studentId]);
  return result.rows.map(row=>({id:row.id,activityName:row.title,createdAt:toIso(row.created_at),textContent:row.content,missionTitle:row.title,source:'mission' as const}));
}

export async function listQuickMissionsForStudent(studentId: string): Promise<QuickModule[]> {
  const result = await getPool().query<any>(`
    SELECT module.id module_id,module.title module_title,module.description module_description,module.position module_position,
      mission.id,mission.title,mission.description,mission.request,mission.estimated_minutes,mission.due_at,
      mission.is_active,mission.created_at,
      (mission.due_at IS NOT NULL AND mission.due_at <= NOW()) AS is_expired,
      EXISTS (SELECT 1 FROM metalab_student_deliveries delivery WHERE delivery.quick_mission_id = mission.id AND delivery.student_id = $1) AS submitted
    FROM metalab_quick_modules module
    JOIN metalab_quick_missions mission ON mission.module_id=module.id
    WHERE module.is_published = TRUE
    ORDER BY module.position,mission.created_at DESC
  `, [studentId]);
  const modules = new Map<string, QuickModule>();
  for (const row of result.rows) {
    let module = modules.get(row.module_id);
    if (!module) {
      module = { id: row.module_id, title: row.module_title, description: row.module_description, position: row.module_position, isPublished: true, missions: [] };
      modules.set(module.id, module);
    }
    module.missions.push({ ...mapQuickMission(row), isExpired: row.is_expired, submitted: row.submitted });
  }
  return [...modules.values()];
}

export async function listQuickModulesForTeacher(): Promise<QuickModule[]> {
  const result = await getPool().query<any>(`
    SELECT module.id module_id,module.title module_title,module.description module_description,module.position module_position,module.is_published,
      mission.id,mission.title,mission.description,mission.request,mission.estimated_minutes,mission.due_at,mission.is_active,mission.created_at,
      (SELECT COUNT(*) FROM metalab_student_deliveries delivery WHERE delivery.quick_mission_id=mission.id)::int submission_count
    FROM metalab_quick_modules module LEFT JOIN metalab_quick_missions mission ON mission.module_id=module.id
    ORDER BY module.position,module.created_at,mission.created_at DESC
  `);
  const modules = new Map<string, QuickModule>();
  for (const row of result.rows) {
    let module = modules.get(row.module_id);
    if (!module) {
      module = { id: row.module_id, title: row.module_title, description: row.module_description, position: row.module_position, isPublished: row.is_published, missions: [] };
      modules.set(module.id, module);
    }
    if (row.id) module.missions.push(mapQuickMission(row));
  }
  return [...modules.values()];
}

export async function createQuickModule(input: { title: string; description: string }) {
  const id = randomUUID();
  await getPool().query(`INSERT INTO metalab_quick_modules (id,title,description,position) VALUES ($1,$2,$3,(SELECT COALESCE(MAX(position),0)+1 FROM metalab_quick_modules))`, [id,input.title,input.description]);
  return id;
}

export async function setQuickModulePublished(id: string, published: boolean) {
  const result = await getPool().query(`UPDATE metalab_quick_modules SET is_published=$2,updated_at=NOW() WHERE id=$1 RETURNING id`, [id,published]);
  return Boolean(result.rowCount);
}

export async function createQuickMission(input: { moduleId: string; title: string; description: string; request: string; estimatedMinutes: number; dueAt: string | null }) {
  const result = await getPool().query<QuickMissionRow>(`
    INSERT INTO metalab_quick_missions (id,module_id,title,description,request,estimated_minutes,due_at,is_active)
    SELECT $1,module.id,$3,$4,$5,$6,$7,FALSE FROM metalab_quick_modules module WHERE module.id=$2
    RETURNING id,title,description,request,estimated_minutes,due_at,is_active,created_at
  `, [randomUUID(),input.moduleId,input.title,input.description,input.request,input.estimatedMinutes,input.dueAt]);
  return result.rows[0] ? mapQuickMission(result.rows[0]) : null;
}

export async function listClassroomForTeacher(responsibleTeacherId?: string): Promise<ClassroomModule[]> {
  const pool = getPool();
  const [modules, missions, tasks, submissions] = await Promise.all([
    pool.query<any>(`SELECT module.id,module.title,module.description,module.position,module.is_published,module.class_id,class.name AS class_name FROM metalab_teacher_modules module LEFT JOIN metalab_classes class ON class.id=module.class_id WHERE ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes own_class WHERE own_class.id=module.class_id AND own_class.responsible_teacher_id=$1)) ORDER BY module.position,module.created_at`,[responsibleTeacherId??null]),
    pool.query<any>(`SELECT mission.id,mission.module_id,mission.title,mission.objective,mission.description,mission.position,mission.is_published FROM metalab_teacher_missions mission JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$1)) ORDER BY mission.position,mission.created_at`,[responsibleTeacherId??null]),
    pool.query<any>(`SELECT task.id,task.mission_id,task.prompt,task.description,task.task_type,task.options,task.settings,task.is_required,task.position,task.is_published FROM metalab_teacher_tasks task JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$1)) ORDER BY task.position,task.created_at`,[responsibleTeacherId??null]),
    pool.query<any>(`SELECT answer.task_id, COUNT(answer.id)::int AS count FROM metalab_teacher_task_submissions answer JOIN metalab_teacher_tasks task ON task.id=answer.task_id JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$1)) GROUP BY answer.task_id`,[responsibleTeacherId??null])
  ]);
  const counts = new Map(submissions.rows.map((row: any) => [row.task_id, row.count]));
  const taskMap = new Map<string, ClassroomTask[]>();
  for (const row of tasks.rows) {
    const list = taskMap.get(row.mission_id) || [];
    list.push({ id: row.id, prompt: row.prompt, description: row.description || '', type: row.task_type, required: row.is_required !== false, settings: row.settings || {}, options: row.options || [], position: row.position, isPublished: row.is_published, submissionCount: Number(counts.get(row.id) || 0) });
    taskMap.set(row.mission_id, list);
  }
  const missionMap = new Map<string, ClassroomMission[]>();
  for (const row of missions.rows) {
    const list = missionMap.get(row.module_id) || [];
    list.push({ id: row.id, moduleId: row.module_id, title: row.title, objective: row.objective, description: row.description, position: row.position, isPublished: row.is_published, tasks: taskMap.get(row.id) || [] });
    missionMap.set(row.module_id, list);
  }
  return modules.rows.map((row: any) => ({ id: row.id, title: row.title, description: row.description, position: row.position, isPublished: row.is_published, classId: row.class_id, className: row.class_name, missions: missionMap.get(row.id) || [] }));
}

export async function listClassroomForStudent(studentId: string): Promise<ClassroomModule[]> {
  const result = await getPool().query<any>(`
    SELECT module.id module_id,module.title module_title,module.description module_description,module.position module_position,module.class_id,class.name AS class_name,
      mission.id mission_id,mission.title mission_title,mission.objective mission_objective,mission.description mission_description,mission.position mission_position,
      task.id task_id,task.prompt task_prompt,task.description task_description,task.task_type,task.options,task.settings task_settings,task.is_required task_required,task.position task_position,
      submission.id submission_id,submission.answer,submission.submitted_at
    FROM metalab_teacher_modules module LEFT JOIN metalab_classes class ON class.id=module.class_id
    LEFT JOIN metalab_teacher_missions mission ON mission.module_id=module.id
    LEFT JOIN metalab_teacher_tasks task ON task.mission_id=mission.id
    LEFT JOIN LATERAL (SELECT id,answer,submitted_at FROM metalab_teacher_task_submissions WHERE task_id=task.id AND student_id=$1 ORDER BY submitted_at DESC LIMIT 1) submission ON TRUE
      WHERE module.is_published=TRUE AND (module.class_id IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$1 AND assignment.class_id=module.class_id))
    ORDER BY module.position,mission.position,task.position
  `, [studentId]);
  const modules = new Map<string, ClassroomModule>();
  for (const row of result.rows) {
    let module = modules.get(row.module_id);
    if (!module) { module = { id: row.module_id, title: row.module_title, description: row.module_description, position: row.module_position, isPublished: true, classId: row.class_id, className: row.class_name, missions: [] }; modules.set(row.module_id, module); }
    if (row.mission_id) {
      let mission = module.missions.find(item => item.id === row.mission_id);
      if (!mission) { mission = { id: row.mission_id, moduleId: row.module_id, title: row.mission_title, objective: row.mission_objective, description: row.mission_description, position: row.mission_position, isPublished: true, tasks: [] }; module.missions.push(mission); }
      if (row.task_id) mission.tasks.push({ id: row.task_id, prompt: row.task_prompt, description: row.task_description || '', type: row.task_type, required: row.task_required !== false, settings: row.task_settings || {}, options: row.options || [], position: row.task_position, isPublished: true, ...(row.submission_id ? { submissions: [{ id: row.submission_id, studentId, answer: row.answer, submittedAt: toIso(row.submitted_at) }] } : {}) });
    }
  }
  return [...modules.values()];
}

export async function createClassroomModule(input: { title: string; description: string; classId?: string | null }, createdBy?: string) {
  const id = randomUUID();
  const result = await getPool().query(`INSERT INTO metalab_teacher_modules (id,title,description,position,class_id,created_by)
    SELECT $1,$2,$3,COALESCE((SELECT MAX(position)+1 FROM metalab_teacher_modules WHERE class_id IS NOT DISTINCT FROM $4::uuid),1),$4,$5
    WHERE ($5::uuid IS NULL AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes WHERE id=$4)))
       OR ($5::uuid IS NOT NULL AND EXISTS(SELECT 1 FROM metalab_classes WHERE id=$4 AND responsible_teacher_id=$5)) RETURNING id`, [id,input.title,input.description,input.classId??null,createdBy??null]);
  if (!result.rowCount) throw new Error('CLASSROOM_CLASS_OUT_OF_SCOPE');
  return id;
}
export async function createClassroomMission(input: { moduleId: string; title: string; objective: string; description: string }, responsibleTeacherId?: string) {
  const id = randomUUID();
  const result = await getPool().query(`INSERT INTO metalab_teacher_missions (id,module_id,title,objective,description,position)
    SELECT $1,module.id,$3,$4,$5,COALESCE((SELECT MAX(position)+1 FROM metalab_teacher_missions WHERE module_id=module.id),1) FROM metalab_teacher_modules module
    WHERE module.id=$2 AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$6)) RETURNING id`, [id,input.moduleId,input.title,input.objective,input.description,responsibleTeacherId??null]);
  if (!result.rowCount) throw new Error('CLASSROOM_ITEM_OUT_OF_SCOPE');
  return id;
}
export async function createClassroomTask(input: { missionId: string; prompt: string; description: string; type: ClassroomTaskType; required: boolean; settings: Record<string, unknown>; options: Array<{ value: string; label: string }> }, responsibleTeacherId?: string) {
  const id = randomUUID();
  const result = await getPool().query(`INSERT INTO metalab_teacher_tasks (id,mission_id,prompt,description,task_type,options,settings,is_required,position,is_published)
    SELECT $1,mission.id,$3,$4,$5,$6::jsonb,$7::jsonb,$8,COALESCE((SELECT MAX(position)+1 FROM metalab_teacher_tasks WHERE mission_id=mission.id),1),TRUE
    FROM metalab_teacher_missions mission JOIN metalab_teacher_modules module ON module.id=mission.module_id
    WHERE mission.id=$2 AND ($9::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$9)) RETURNING id`, [id,input.missionId,input.prompt,input.description,input.type,JSON.stringify(input.options),JSON.stringify(input.settings),input.required,responsibleTeacherId??null]);
  if (!result.rowCount) throw new Error('CLASSROOM_ITEM_OUT_OF_SCOPE');
  return id;
}
export async function setClassroomPublished(kind: 'module', id: string, published: boolean, responsibleTeacherId?: string) {
  if (kind !== 'module') return false;
  const result = await getPool().query(`UPDATE metalab_teacher_modules module SET is_published=$2,updated_at=NOW() WHERE module.id=$1 AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$3)) RETURNING id`, [id,published,responsibleTeacherId??null]);
  return Boolean(result.rowCount);
}
export async function submitClassroomTask(input: { studentId: string; taskId: string; answer: unknown }) {
  const result = await getPool().query<{ id: string; submitted_at: Date | string }>(`
    INSERT INTO metalab_teacher_task_submissions (id,student_id,task_id,answer)
    SELECT $1,$2,task.id,$4::jsonb FROM metalab_teacher_tasks task
      JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
      JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.is_published=TRUE
    WHERE task.id=$3 AND (module.class_id IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$2 AND assignment.class_id=module.class_id))
    RETURNING id,submitted_at
  `, [randomUUID(),input.studentId,input.taskId,JSON.stringify(input.answer)]);
  return result.rows[0] ? { id: result.rows[0].id, submittedAt: toIso(result.rows[0].submitted_at) } : null;
}

export async function getPublishedClassroomMissionTasks(missionId:string, studentId?: string) {
  const result=await getPool().query<any>(`
    SELECT task.id,task.prompt,task.description,task.task_type,task.options,task.settings,task.is_required
    FROM metalab_teacher_tasks task JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
    JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.is_published=TRUE
    WHERE mission.id=$1 AND ($2::uuid IS NULL OR module.class_id IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$2 AND assignment.class_id=module.class_id)) ORDER BY task.position,task.created_at
  `,[missionId,studentId??null]);
  return result.rows.map(row=>({id:row.id,prompt:row.prompt,description:row.description,type:row.task_type as ClassroomTaskType,options:row.options as Array<{value:string;label:string}>,settings:row.settings||{},required:row.is_required!==false}));
}

export async function submitClassroomMissionResponse(input:{studentId:string;missionId:string;answers:Array<{taskId:string;answer:unknown}>}) {
  const responseId=randomUUID();
  return transaction(async client=>{
    const inserted:string[]=[];
    for(const item of input.answers){
      const result=await client.query<{id:string;submitted_at:Date|string}>(`
        INSERT INTO metalab_teacher_task_submissions (id,response_id,student_id,task_id,answer)
        SELECT $1,$2,$3,task.id,$5::jsonb FROM metalab_teacher_tasks task
        JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
        JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.is_published=TRUE
        WHERE task.id=$4 AND mission.id=$6
          AND (module.class_id IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$3 AND assignment.class_id=module.class_id))
          AND NOT EXISTS(SELECT 1 FROM metalab_teacher_task_submissions old WHERE old.task_id=task.id AND old.student_id=$3)
        RETURNING id,submitted_at
      `,[randomUUID(),responseId,input.studentId,item.taskId,JSON.stringify(item.answer),input.missionId]);
      if(result.rows[0])inserted.push(result.rows[0].id);
    }
    if(!inserted.length)return null;
    const time=await client.query<{submitted_at:Date|string}>(`SELECT submitted_at FROM metalab_teacher_task_submissions WHERE id=$1`,[inserted[0]]);
    return {responseId,submissionCount:inserted.length,submittedAt:toIso(time.rows[0].submitted_at)};
  });
}

export async function getPublishedClassroomTask(taskId: string, studentId?: string) {
  const result = await getPool().query<any>(`
    SELECT task.id,task.task_type,task.options,task.is_required,task.settings FROM metalab_teacher_tasks task
    JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
    JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.is_published=TRUE
    WHERE task.id=$1 AND ($2::uuid IS NULL OR module.class_id IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$2 AND assignment.class_id=module.class_id))
  `, [taskId, studentId??null]);
  const row = result.rows[0];
  return row ? { id: row.id, type: row.task_type as ClassroomTaskType, required: row.is_required !== false, settings: row.settings || {}, options: row.options as Array<{ value: string; label: string }> } : null;
}
export async function listTeacherClassroomSubmissionsForStudent(studentId: string, responsibleTeacherId?: string) {
  const result = await getPool().query<any>(`
    SELECT submission.id,submission.answer,submission.submitted_at,task.prompt,task.task_type,mission.title mission_title,module.title module_title
    FROM metalab_teacher_task_submissions submission JOIN metalab_teacher_tasks task ON task.id=submission.task_id
    JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id
    WHERE submission.student_id=$1 AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$2)) ORDER BY submission.submitted_at DESC
  `, [studentId,responsibleTeacherId??null]);
  return result.rows.map(row => ({ id: row.id, answer: row.answer, submittedAt: toIso(row.submitted_at), prompt: row.prompt, type: row.task_type, missionTitle: row.mission_title, moduleTitle: row.module_title }));
}
export async function getTeacherClassroomProgress(studentId: string, responsibleTeacherId?: string) {
  const result = await getPool().query<{ completed: number | string; total: number | string }>(`
    SELECT
      (SELECT COUNT(DISTINCT submission.task_id) FROM metalab_teacher_task_submissions submission JOIN metalab_teacher_tasks task ON task.id=submission.task_id JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE submission.student_id=$1 AND module.is_published AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$2))) AS completed,
      (SELECT COUNT(*) FROM metalab_teacher_tasks task JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE module.is_published AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=module.class_id AND class.responsible_teacher_id=$2))) AS total
  `,[studentId,responsibleTeacherId??null]);
  return { completed:Number(result.rows[0]?.completed||0), total:Number(result.rows[0]?.total||0) };
}

export async function getStudentDelivery(studentId: string, deliveryId: string): Promise<StudentDeliveryFile | null> {
  const result = await getPool().query<DeliveryRow>(`
    SELECT id, activity_name, description, class_date, file_name, mime_type, size_bytes, file_data, created_at
    FROM metalab_student_deliveries WHERE student_id = $1 AND id = $2 AND file_data IS NOT NULL
  `, [studentId, deliveryId]);
  return result.rows[0] ? { ...mapDelivery(result.rows[0]), fileData: result.rows[0].file_data! } : null;
}

export async function getTeacherDelivery(deliveryId: string, responsibleTeacherId?: string): Promise<StudentDeliveryFile | null> {
  const result = await getPool().query<DeliveryRow>(`
    SELECT id, activity_name, description, class_date, file_name, mime_type, size_bytes, file_data, created_at
    FROM metalab_student_deliveries delivery WHERE id = $1 AND delivery.file_data IS NOT NULL
      AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM metalab_classes class
        WHERE class.responsible_teacher_id=$2
          AND class.id=COALESCE(delivery.class_id,(
            SELECT history.class_id FROM metalab_student_class_history history
            WHERE history.student_id=delivery.student_id AND history.started_at<=delivery.created_at
              AND (history.ended_at IS NULL OR history.ended_at>delivery.created_at)
            ORDER BY history.started_at DESC LIMIT 1
          ))
      ))
  `, [deliveryId,responsibleTeacherId??null]);
  return result.rows[0] ? { ...mapDelivery(result.rows[0]), fileData: result.rows[0].file_data! } : null;
}

export async function registerStudentAccountWithSession(input: {
  name: string;
  email: string;
  birthDate: string;
  cpfDigest: string | null;
  passwordHash: string;
  privacyNoticeVersion: string;
}) {
  const session = createSessionMaterial();
  const result = await transaction(async client => {
    const lockKeys = [`credential-email:${input.email}`, `credential-cpf:${input.cpfDigest}`].sort();
    for (const key of lockKeys) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);

    const duplicate = await client.query<{ id: string }>(`
      SELECT id FROM metalab_students
      WHERE archived_at IS NULL AND password_hash IS NOT NULL
        AND (LOWER(email) = $1 OR ($2::text IS NOT NULL AND cpf_digest = $2))
      LIMIT 1
    `, [input.email, input.cpfDigest]);
    if (duplicate.rowCount) throw new Error('STUDENT_CREDENTIALS_ALREADY_REGISTERED');

    const studentId = randomUUID();
    const inserted = await client.query<StudentRow>(`
      WITH account_time AS (SELECT clock_timestamp() AS created_at)
      INSERT INTO metalab_students
        (id, full_name, email, birth_date, cpf_digest, password_hash, privacy_notice_version,
         created_at, updated_at, photo_sharing_consent, photo_sharing_consent_at,
         cpf_pending_since, cpf_pending_expires_at, cpf_regularized_at)
      SELECT $1, $2, $3, $4, $5, $6, $7, account_time.created_at, account_time.created_at,
         FALSE, NULL,
         CASE WHEN $5::text IS NULL THEN account_time.created_at ELSE NULL END,
         CASE WHEN $5::text IS NULL THEN account_time.created_at + INTERVAL '24 hours' ELSE NULL END,
         NULL
      FROM account_time
      RETURNING id, full_name, created_at, photo_sharing_consent,
        CASE
          WHEN cpf_digest IS NOT NULL THEN 'complete'
          WHEN cpf_pending_expires_at <= clock_timestamp() THEN 'expired'
          WHEN cpf_pending_expires_at IS NOT NULL THEN 'pending'
          ELSE 'unknown'
        END AS cpf_status,
        cpf_pending_expires_at,
        CASE WHEN cpf_digest IS NULL AND cpf_pending_expires_at IS NOT NULL
          THEN GREATEST(0, CEIL(EXTRACT(EPOCH FROM (cpf_pending_expires_at - clock_timestamp()))))::integer
          ELSE NULL END AS cpf_seconds_remaining
    `, [studentId, input.name, input.email, input.birthDate, input.cpfDigest, input.passwordHash, input.privacyNoticeVersion]);
    const student = mapStudent(inserted.rows[0]);
    await client.query(`
      INSERT INTO metalab_student_sessions (id, student_id, token_hash, expires_at)
      VALUES ($1, $2, $3, $4)
    `, [session.id, student.id, session.tokenHash, session.expiresAt]);
    return student;
  });
  return { student: result, token: session.token };
}

export async function authenticateStudentWithPassword(identifier: string, password: string) {
  const normalized = identifier.trim();
  const isCpf = /^\d[\d.\-\s]{9,16}$/u.test(normalized);
  const digest = isCpf ? hashStudentCpf(normalized) : null;
  const result = await getPool().query<StudentRow & { password_hash: string }>(`
    SELECT id, full_name, created_at, photo_sharing_consent, password_hash,
      CASE
        WHEN cpf_digest IS NOT NULL THEN 'complete'
        WHEN cpf_pending_expires_at <= clock_timestamp() THEN 'expired'
        WHEN cpf_pending_expires_at IS NOT NULL THEN 'pending'
        ELSE 'unknown'
      END AS cpf_status,
      cpf_pending_expires_at,
      CASE WHEN cpf_digest IS NULL AND cpf_pending_expires_at IS NOT NULL
        THEN GREATEST(0, CEIL(EXTRACT(EPOCH FROM (cpf_pending_expires_at - clock_timestamp()))))::integer
        ELSE NULL END AS cpf_seconds_remaining
    FROM metalab_students
    WHERE archived_at IS NULL AND password_hash IS NOT NULL
      AND ${isCpf ? 'cpf_digest = $1' : 'LOWER(email) = $1'}
    LIMIT 1
  `, [isCpf ? digest : normalized.toLowerCase()]);
  const row = result.rows[0];
  if (!row) {
    await verifyStudentPassword(password, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    throw new Error('STUDENT_AUTH_INVALID');
  }
  if (!await verifyStudentPassword(password, row.password_hash)) {
    const temporaryCredential = await temporaryStudentCredentialStatus(row.id, password);
    if (temporaryCredential === 'active') throw new Error('STUDENT_TEMPORARY_CREDENTIAL_NOT_LOGIN');
    if (temporaryCredential === 'expired') throw new Error('STUDENT_TEMPORARY_CREDENTIAL_EXPIRED');
    throw new Error('STUDENT_AUTH_INVALID');
  }

  const session = createSessionMaterial();
  await getPool().query(`
    INSERT INTO metalab_student_sessions (id, student_id, token_hash, expires_at)
    VALUES ($1, $2, $3, $4)
  `, [session.id, row.id, session.tokenHash, session.expiresAt]);
  return { student: mapStudent(row), token: session.token };
}

export async function findStudentBySessionToken(token: string, options: { allowExpiredCpfPending?: boolean } = {}) {
  if (!isSessionToken(token)) return null;
  const tokenHash = hashSessionToken(token);
  const result = await getPool().query<StudentRow>(`
    WITH active_session AS (
      UPDATE metalab_student_sessions
      SET last_seen_at = NOW()
      WHERE token_hash = $1
        AND revoked_at IS NULL
        AND expires_at > NOW()
        AND EXISTS (
          SELECT 1 FROM metalab_students student
          WHERE student.id = metalab_student_sessions.student_id AND student.password_hash IS NOT NULL
            AND ($2::boolean OR student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at > NOW())
        )
      RETURNING student_id
    )
    SELECT student.id, student.full_name, student.created_at, student.photo_sharing_consent,
      CASE
        WHEN student.cpf_digest IS NOT NULL THEN 'complete'
        WHEN student.cpf_pending_expires_at IS NULL THEN 'unknown'
        WHEN student.cpf_pending_expires_at <= clock_timestamp() THEN 'expired'
        ELSE 'pending'
      END AS cpf_status,
      student.cpf_pending_expires_at,
      CASE WHEN student.cpf_digest IS NULL AND student.cpf_pending_expires_at IS NOT NULL
        THEN GREATEST(0, CEIL(EXTRACT(EPOCH FROM (student.cpf_pending_expires_at - clock_timestamp()))))::integer
        ELSE NULL END AS cpf_seconds_remaining
    FROM active_session session
    JOIN metalab_students student ON student.id = session.student_id
    WHERE student.archived_at IS NULL AND student.password_hash IS NOT NULL
      AND ($2::boolean OR student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at > NOW())
  `, [tokenHash, options.allowExpiredCpfPending === true]);
  return result.rows[0] ? mapStudent(result.rows[0]) : null;
}

export async function regularizeStudentCpfForSession(token: string, cpfDigest: string) {
  if (!isSessionToken(token)) return 'invalid_session' as const;
  return transaction(async client => {
    const current = await client.query<{
      id: string;
      cpf_digest: string | null;
      cpf_pending_since: Date | string | null;
      cpf_pending_expires_at: Date | string | null;
    }>(`
      SELECT student.id, student.cpf_digest, student.cpf_pending_since, student.cpf_pending_expires_at
      FROM metalab_student_sessions session
      JOIN metalab_students student ON student.id=session.student_id
      WHERE session.token_hash=$1 AND session.revoked_at IS NULL AND session.expires_at>NOW()
        AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
      FOR UPDATE OF session, student
    `, [hashSessionToken(token)]);
    const row = current.rows[0];
    if (!row) return 'invalid_session' as const;
    if (row.cpf_digest) return 'already_regularized' as const;
    if (!row.cpf_pending_since || !row.cpf_pending_expires_at) return 'not_pending' as const;

    const updated = await client.query(`
      UPDATE metalab_students
      SET cpf_digest=$2, cpf_pending_since=NULL, cpf_pending_expires_at=NULL,
          cpf_regularized_at=clock_timestamp(), updated_at=clock_timestamp()
      WHERE id=$1 AND cpf_digest IS NULL AND cpf_pending_since IS NOT NULL
        AND cpf_pending_expires_at IS NOT NULL
      RETURNING id
    `, [row.id, cpfDigest]);
    return updated.rows[0] ? 'regularized' as const : 'not_pending' as const;
  });
}

/** Authenticates a student only when they belong to an active classroom. */
export async function findEnrolledStudentBySessionToken(token: string) {
  const student = await findStudentBySessionToken(token);
  if (!student) return null;
  const membership = await getPool().query(`
    SELECT 1
    FROM metalab_student_class_assignments assignment
    JOIN metalab_classes classroom ON classroom.id = assignment.class_id
    WHERE assignment.student_id = $1
    LIMIT 1
  `, [student.id]);
  return membership.rowCount ? student : null;
}

export async function getActiveStudentSessionExpiry(token: string) {
  if (!isSessionToken(token)) return null;
  const result = await getPool().query<{ expires_at: Date | string }>(`
    SELECT expires_at FROM metalab_student_sessions
    WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>NOW()
  `, [hashSessionToken(token)]);
  return result.rows[0] ? toIso(result.rows[0].expires_at) : null;
}

export async function getStudentDesktopProvisionExpiry(studentId: string) {
  const result = await getPool().query<{ expires_at: Date | string }>(`
    SELECT CASE
      WHEN student.cpf_digest IS NOT NULL THEN NOW() + INTERVAL '7 days'
      ELSE LEAST(NOW() + INTERVAL '7 days', student.cpf_pending_expires_at)
    END AS expires_at
    FROM metalab_students student
    WHERE student.id=$1 AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
      AND (student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at>NOW())
  `, [studentId]);
  return result.rows[0] ? toIso(result.rows[0].expires_at) : null;
}

export async function findStudentByDesktopSyncToken(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/u.test(token)) return null;
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  const result = await getPool().query<StudentRow & { class_id: string; provision_id: string }>(`
    SELECT student.id,student.full_name,student.created_at,student.photo_sharing_consent,
      CASE
        WHEN student.cpf_digest IS NOT NULL THEN 'complete'
        WHEN student.cpf_pending_expires_at IS NULL THEN 'unknown'
        WHEN student.cpf_pending_expires_at <= clock_timestamp() THEN 'expired'
        ELSE 'pending'
      END AS cpf_status,
      student.cpf_pending_expires_at,
      CASE WHEN student.cpf_digest IS NULL AND student.cpf_pending_expires_at IS NOT NULL
        THEN GREATEST(0, CEIL(EXTRACT(EPOCH FROM (student.cpf_pending_expires_at - clock_timestamp()))))::integer
        ELSE NULL END AS cpf_seconds_remaining,
      provision.class_id,provision.id provision_id
    FROM metalab_desktop_provisions provision
    JOIN metalab_students student ON student.id=provision.student_id AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
    JOIN metalab_student_class_assignments assignment
      ON assignment.student_id=student.id AND assignment.class_id=provision.class_id
    WHERE provision.sync_token_hash=$1 AND provision.revoked_at IS NULL AND provision.expires_at>NOW()
      AND (student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at>NOW())
    LIMIT 1
  `, [tokenHash]);
  return result.rows[0] ? { student: mapStudent(result.rows[0]), classId: result.rows[0].class_id, provisionId: result.rows[0].provision_id } : null;
}

/** Re-issues a short-lived token for the same provision after an online student login.
 * Mission snapshots and operation IDs are intentionally left untouched. */
export async function renewDesktopProvisionAfterStudentLogin(input: {
  provisionId: string; studentId: string; newTokenHash: string;
}) {
  return transaction(async client => {
    const provision = await client.query<{ class_id: string; expires_at: Date | string }>(`
      SELECT provision.class_id,
        CASE WHEN student.cpf_digest IS NULL
          THEN LEAST(NOW() + INTERVAL '7 days', student.cpf_pending_expires_at)
          ELSE NOW() + INTERVAL '7 days'
        END AS expires_at
      FROM metalab_desktop_provisions provision
      JOIN metalab_students student ON student.id=provision.student_id
      WHERE provision.id=$1 AND provision.student_id=$2 AND provision.revoked_at IS NULL
        AND student.archived_at IS NULL AND (student.cpf_digest IS NOT NULL OR student.cpf_pending_expires_at>NOW())
      FOR UPDATE OF provision, student
    `, [input.provisionId, input.studentId]);
    if (!provision.rows[0]) return null;

    const membership = await client.query(`
      SELECT 1 FROM metalab_student_class_assignments
      WHERE student_id=$1 AND class_id=$2
      FOR SHARE
    `, [input.studentId, provision.rows[0].class_id]);
    if (!membership.rowCount) return null;

    const expiresAt = toIso(provision.rows[0].expires_at);
    const updated = await client.query(`
      UPDATE metalab_desktop_provisions
      SET sync_token_hash=$3, expires_at=$4
      WHERE id=$1 AND student_id=$2 AND revoked_at IS NULL
      RETURNING class_id
    `, [input.provisionId, input.studentId, input.newTokenHash, expiresAt]);
    if (!updated.rows[0]) return null;
    return { classId: updated.rows[0].class_id as string, expiresAt };
  });
}

export async function applyDesktopMissionOperation(input: {
  operationId: string; requestHash: string; provisionId: string; studentId: string;
  classId: string; missionId: string; snapshotHash: string;
  answers: Array<{ taskId: string; answer: unknown }>;
}) {
  return transaction(async client => {
    const previous = await client.query<{ request_hash: string; result: unknown }>(
      `SELECT request_hash,result FROM metalab_desktop_sync_operations WHERE operation_id=$1`, [input.operationId]);
    if (previous.rows[0]) {
      if (previous.rows[0].request_hash !== input.requestHash) throw new Error('DESKTOP_OPERATION_ID_REUSED');
      return { result: previous.rows[0].result as Record<string, unknown>, duplicate: true };
    }
    const provision = await client.query<{ mission_hashes: Record<string, string> }>(`
      SELECT mission_hashes FROM metalab_desktop_provisions
      WHERE id=$1 AND student_id=$2 AND class_id=$3 AND revoked_at IS NULL AND expires_at>NOW()
      FOR UPDATE
    `, [input.provisionId, input.studentId, input.classId]);
    if (!provision.rows[0]) throw new Error('DESKTOP_PROVISION_EXPIRED');
    if (provision.rows[0].mission_hashes[input.missionId] !== input.snapshotHash) throw new Error('DESKTOP_SNAPSHOT_CONFLICT');
    const membership = await client.query(`
      SELECT 1 FROM metalab_student_class_assignments assignment
      WHERE assignment.student_id=$1 AND assignment.class_id=$2
    `, [input.studentId, input.classId]);
    if (!membership.rowCount) throw new Error('DESKTOP_CLASS_ACCESS_REVOKED');

    const responseId = randomUUID();
    const inserted: Array<{ id: string; submitted_at: Date | string }> = [];
    for (const item of input.answers) {
      const result = await client.query<{ id: string; submitted_at: Date | string }>(`
        INSERT INTO metalab_teacher_task_submissions (id,response_id,student_id,task_id,answer)
        SELECT $1,$2,$3,task.id,$5::jsonb FROM metalab_teacher_tasks task
        JOIN metalab_teacher_missions mission ON mission.id=task.mission_id
        JOIN metalab_teacher_modules module ON module.id=mission.module_id AND module.is_published=TRUE
        WHERE task.id=$4 AND mission.id=$6
          AND NOT EXISTS(SELECT 1 FROM metalab_teacher_task_submissions old WHERE old.task_id=task.id AND old.student_id=$3)
        RETURNING id,submitted_at
      `, [randomUUID(), responseId, input.studentId, item.taskId, JSON.stringify(item.answer), input.missionId]);
      if (result.rows[0]) inserted.push(result.rows[0]);
    }
    if (!inserted.length || inserted.length !== input.answers.length) throw new Error('DESKTOP_MISSION_ALREADY_SUBMITTED');
    const submittedAt = toIso(inserted[0].submitted_at);
    const response = { responseId, submissionCount: inserted.length, submittedAt };
    await client.query(`INSERT INTO metalab_desktop_sync_operations
      (operation_id,provision_id,student_id,mission_id,request_hash,result)
      VALUES($1,$2,$3,$4,$5,$6::jsonb)`,
      [input.operationId, input.provisionId, input.studentId, input.missionId, input.requestHash, JSON.stringify(response)]);
    return { result: response, duplicate: false };
  });
}

export async function revokeSession(token: string) {
  if (!isSessionToken(token)) return;
  await getPool().query(`
    UPDATE metalab_student_sessions
    SET revoked_at = COALESCE(revoked_at, NOW())
    WHERE token_hash = $1
  `, [hashSessionToken(token)]);
}

export async function listTeacherStudents(totalMissions: number, archived = false, responsibleTeacherId?: string): Promise<TeacherStudentSummary[]> {
  const result = await getPool().query<{
    id: string;
    full_name: string;
    email: string;
    birth_date: Date | string;
    created_at: Date | string;
    business_name: string | null;
    business_segment: string | null;
    business_description: string | null;
    class_id: string | null;
    class_name: string | null;
    main_offering: string | null;
    target_audience: string | null;
    differentiator: string | null;
    classroom_completed: number | string;
    classroom_total: number | string;
    completed_missions: number | string;
    last_activity: Date | string;
  }>(`
    SELECT student.id, student.full_name, student.email, student.birth_date, student.created_at,
           business.name AS business_name, business.segment AS business_segment,
           business.description AS business_description, business.main_offering, business.target_audience, business.differentiator,
           class_row.id AS class_id, class_row.name AS class_name,
           COUNT(DISTINCT progress.mission_id) FILTER (WHERE progress.status = 'completed') AS completed_missions,
           CASE WHEN $1::uuid IS NULL THEN (SELECT COUNT(DISTINCT submission.task_id) FROM metalab_teacher_task_submissions submission JOIN metalab_teacher_tasks task ON task.id=submission.task_id JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE submission.student_id=student.id AND module.is_published) ELSE 0 END AS classroom_completed,
           CASE WHEN $1::uuid IS NULL THEN (SELECT COUNT(*) FROM metalab_teacher_tasks task JOIN metalab_teacher_missions mission ON mission.id=task.mission_id JOIN metalab_teacher_modules module ON module.id=mission.module_id WHERE module.is_published) ELSE 0 END AS classroom_total,
           CASE WHEN $1::uuid IS NULL THEN GREATEST(student.created_at, COALESCE(MAX(progress.updated_at), student.created_at),
             COALESCE(MAX(photo.created_at), student.created_at),
             COALESCE((SELECT MAX(delivery.created_at) FROM metalab_student_deliveries delivery WHERE delivery.student_id = student.id), student.created_at),
             COALESCE((SELECT MAX(answer.submitted_at) FROM metalab_teacher_task_submissions answer WHERE answer.student_id = student.id), student.created_at))
             ELSE COALESCE((SELECT MAX(event.occurred_at) FROM metalab_student_activity_events event JOIN metalab_classes owned_class ON owned_class.id=event.class_id WHERE event.student_id=student.id AND owned_class.responsible_teacher_id=$1),student.created_at) END AS last_activity
    FROM metalab_students student
    LEFT JOIN metalab_businesses business ON business.student_id = student.id
    LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id=student.id
    LEFT JOIN metalab_classes class_row ON class_row.id=assignment.class_id
    LEFT JOIN metalab_mission_progress progress ON progress.student_id = student.id
    LEFT JOIN metalab_student_photos photo ON photo.student_id = student.id
    WHERE student.archived_at IS ${archived ? 'NOT ' : ''}NULL
      AND student.password_hash IS NOT NULL
      AND ($1::uuid IS NULL OR class_row.responsible_teacher_id = $1)
    GROUP BY student.id, business.name, business.segment, business.description, business.main_offering, business.target_audience, business.differentiator, class_row.id, class_row.name
    ORDER BY last_activity DESC, student.full_name ASC
  `, [responsibleTeacherId ?? null]);
  return result.rows.map(row => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    birthDate: row.birth_date instanceof Date ? row.birth_date.toISOString().slice(0, 10) : String(row.birth_date).slice(0, 10),
    createdAt: toIso(row.created_at),
    businessName: row.business_name,
    businessSegment: row.business_segment,
    businessDescription: row.business_description,
    mainOffering: row.main_offering,
    targetAudience: row.target_audience,
    differentiator: row.differentiator,
    completedMissions: Number(row.completed_missions) + Number(row.classroom_completed),
    totalMissions: totalMissions + Number(row.classroom_total),
    lastActivity: toIso(row.last_activity)
    ,classId: row.class_id,
    className: row.class_name
  }));
}

export async function listTeacherClasses(responsibleTeacherId?: string): Promise<TeacherClass[]> {
  const result = await getPool().query<{ id:string; name:string; join_code:string; student_count:number|string; responsible_teacher_id:string|null }>(`
    SELECT class.id,class.name,class.join_code,class.responsible_teacher_id,COUNT(student.id)::int AS student_count
    FROM metalab_classes class
    LEFT JOIN metalab_student_class_assignments assignment ON assignment.class_id=class.id
    LEFT JOIN metalab_students student ON student.id=assignment.student_id AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
    WHERE ($1::uuid IS NULL OR class.responsible_teacher_id = $1)
    GROUP BY class.id,class.name,class.join_code ORDER BY class.name
  `, [responsibleTeacherId ?? null]);
  return result.rows.map(row=>({id:row.id,name:row.name,joinCode:row.join_code,studentCount:Number(row.student_count),responsibleTeacherId:row.responsible_teacher_id}));
}

export async function createTeacherClass(name:string, responsibleTeacherId?: string) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from(randomBytes(8), byte => alphabet[byte & 31]).join('');
  const result= responsibleTeacherId
    ? await getPool().query<{id:string;join_code:string}>(`INSERT INTO metalab_classes (id,name,join_code,responsible_teacher_id) VALUES ($1,$2,$3,$4) ON CONFLICT (name) DO NOTHING RETURNING id,join_code`,[randomUUID(),name,code,responsibleTeacherId])
    : await getPool().query<{id:string;join_code:string}>(`INSERT INTO metalab_classes (id,name,join_code) VALUES ($1,$2,$3) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id,join_code`,[randomUUID(),name,code]);
  return result.rows[0] ? { id: result.rows[0].id, joinCode: result.rows[0].join_code } : null;
}

export async function assignStudentToClass(studentId:string,classId:string|null,responsibleTeacherId?: string) {
  return transaction(async client=>{
    const current=await client.query<{class_id:string;responsible_teacher_id:string|null}>('SELECT assignment.class_id,class.responsible_teacher_id FROM metalab_student_class_assignments assignment JOIN metalab_classes class ON class.id=assignment.class_id WHERE assignment.student_id=$1',[studentId]);
    if (responsibleTeacherId && current.rows[0] && current.rows[0].responsible_teacher_id !== responsibleTeacherId) return false;
    if((current.rows[0]?.class_id??null)===classId)return true;
    await client.query("SELECT set_config('metalab.actor_role','teacher',true)");
    if(classId===null){await client.query(`DELETE FROM metalab_student_class_assignments WHERE student_id=$1 AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes owned WHERE owned.id=metalab_student_class_assignments.class_id AND owned.responsible_teacher_id=$2))`,[studentId,responsibleTeacherId??null]);await client.query(`UPDATE metalab_student_class_history SET ended_at=NOW(),changed_by='teacher' WHERE student_id=$1 AND ended_at IS NULL`,[studentId]);return true;}
    const result=await client.query(`INSERT INTO metalab_student_class_assignments (student_id,class_id) SELECT $1,$2 WHERE EXISTS(SELECT 1 FROM metalab_students WHERE id=$1 AND archived_at IS NULL) AND EXISTS(SELECT 1 FROM metalab_classes WHERE id=$2 AND ($3::uuid IS NULL OR responsible_teacher_id=$3)) ON CONFLICT(student_id) DO UPDATE SET class_id=EXCLUDED.class_id,assigned_at=NOW() WHERE $3::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes old_class WHERE old_class.id=metalab_student_class_assignments.class_id AND old_class.responsible_teacher_id=$3) RETURNING student_id`,[studentId,classId,responsibleTeacherId??null]);
    if(result.rowCount&&classId!==current.rows[0]?.class_id){await client.query(`UPDATE metalab_student_class_history SET ended_at=NOW(),changed_by='teacher' WHERE student_id=$1 AND ended_at IS NULL`,[studentId]);await client.query(`INSERT INTO metalab_student_class_history(student_id,class_id,started_at,changed_by) VALUES($1,$2,NOW(),'teacher')`,[studentId,classId]);}
    return Boolean(result.rowCount);
  });
}

export async function getStudentClass(studentId: string): Promise<StudentClass | null> {
  try {
    const result = await getPool().query<{ id: string; name: string; join_code: string; responsible_teacher_name: string | null }>(`
      SELECT class.id, class.name, class.join_code, teacher.full_name AS responsible_teacher_name
      FROM metalab_student_class_assignments assignment
      JOIN metalab_classes class ON class.id = assignment.class_id
      LEFT JOIN metalab_teacher_accounts teacher ON teacher.id=class.responsible_teacher_id AND teacher.account_state='active'
      WHERE assignment.student_id = $1
    `, [studentId]);
    const row = result.rows[0];
    return row ? { id: row.id, name: row.name, joinCode: row.join_code, responsibleTeacherName: row.responsible_teacher_name } : null;
  } catch(error) {
    const code=error&&typeof error==='object'&&'code'in error?String(error.code):'';
    if(code!=='42P01'&&code!=='42703')throw error;
    const legacy=await getPool().query<{id:string;name:string;join_code:string}>(`SELECT class.id,class.name,class.join_code FROM metalab_student_class_assignments assignment JOIN metalab_classes class ON class.id=assignment.class_id WHERE assignment.student_id=$1`,[studentId]);
    const row=legacy.rows[0];return row?{id:row.id,name:row.name,joinCode:row.join_code,responsibleTeacherName:null}:null;
  }
}

export async function getStudentProfile(studentId: string) {
  const result = await getPool().query<{ id: string; full_name: string; email: string; profile_bio: string; has_avatar: boolean; class_id: string | null; class_name: string | null; join_code: string | null; teacher_name: string | null }>(`
    SELECT student.id,student.full_name,student.email,student.profile_bio,
      student.instalab_avatar_data IS NOT NULL AS has_avatar,
      class.id AS class_id,class.name AS class_name,class.join_code,teacher.full_name AS teacher_name
    FROM metalab_students student
    LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id=student.id
    LEFT JOIN metalab_classes class ON class.id=assignment.class_id
    LEFT JOIN metalab_teacher_accounts teacher ON teacher.id=class.responsible_teacher_id AND teacher.account_state='active'
    WHERE student.id=$1 AND student.archived_at IS NULL
  `,[studentId]);
  const row=result.rows[0];
  return row ? { id:row.id,fullName:row.full_name,email:row.email,bio:row.profile_bio,hasAvatar:row.has_avatar,class:row.class_id?{id:row.class_id,name:row.class_name,joinCode:row.join_code,responsibleTeacherName:row.teacher_name}:null } : null;
}

export async function updateStudentProfileBio(studentId:string,bio:string) {
  const result=await getPool().query(`UPDATE metalab_students SET profile_bio=$2,updated_at=NOW() WHERE id=$1 AND archived_at IS NULL RETURNING id`,[studentId,bio]);
  return Boolean(result.rowCount);
}

export async function listStudentClassmates(studentId: string) {
  const result = await getPool().query<{ id: string; full_name: string; business_name: string | null }>(`
    SELECT student.id, student.full_name, business.name AS business_name
    FROM metalab_student_class_assignments own_assignment
    JOIN metalab_student_class_assignments class_assignment ON class_assignment.class_id = own_assignment.class_id
    JOIN metalab_students student ON student.id = class_assignment.student_id AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
    LEFT JOIN metalab_businesses business ON business.student_id = student.id
    WHERE own_assignment.student_id = $1
    ORDER BY student.full_name ASC
  `, [studentId]);
  return result.rows.map(row => ({ id: row.id, fullName: row.full_name, businessName: row.business_name }));
}

export async function joinStudentClassByCode(studentId: string, joinCode: string): Promise<StudentClass | null> {
  return transaction(async client => {
    await client.query("SELECT set_config('metalab.actor_role','student',true)");
    let result;
    try { result = await client.query<{ id: string; name: string; join_code: string; responsible_teacher_name: string | null }>(`
      SELECT class.id,class.name,class.join_code,teacher.full_name AS responsible_teacher_name
      FROM metalab_classes class
      LEFT JOIN metalab_teacher_accounts teacher ON teacher.id=class.responsible_teacher_id AND teacher.account_state='active'
      WHERE class.join_code = $1 FOR SHARE OF class
    `, [joinCode.trim().toUpperCase()]); }
    catch(error){const code=error&&typeof error==='object'&&'code'in error?String(error.code):'';if(code!=='42P01'&&code!=='42703')throw error;result=await client.query<{id:string;name:string;join_code:string;responsible_teacher_name:string|null}>(`SELECT id,name,join_code,NULL::text AS responsible_teacher_name FROM metalab_classes WHERE join_code=$1 FOR SHARE`,[joinCode.trim().toUpperCase()]);}
    const row = result.rows[0];
    if (!row) return null;
    const current=await client.query<{class_id:string}>('SELECT class_id FROM metalab_student_class_assignments WHERE student_id=$1',[studentId]);
    if(current.rows[0]?.class_id===row.id)return { id: row.id, name: row.name, joinCode: row.join_code, responsibleTeacherName: row.responsible_teacher_name };
    if (current.rows[0]) {
      await client.query(`UPDATE metalab_student_class_history SET ended_at=NOW() WHERE student_id=$1 AND ended_at IS NULL`, [studentId]);
    }
    await client.query(`
      INSERT INTO metalab_student_class_assignments (student_id, class_id)
      VALUES ($1, $2)
      ON CONFLICT (student_id) DO UPDATE SET class_id = EXCLUDED.class_id, assigned_at = NOW()
    `, [studentId, row.id]);
    await client.query(`INSERT INTO metalab_student_class_history(student_id,class_id,started_at,changed_by) VALUES($1,$2,NOW(),'student')`, [studentId,row.id]);
    return { id: row.id, name: row.name, joinCode: row.join_code, responsibleTeacherName: row.responsible_teacher_name };
  });
}

export async function getStudentBusinessAndClass(studentId: string) {
  const result = await getPool().query<{ student_full_name: string; class_id: string | null; class_name: string | null; business_id: string | null; business_name: string | null; business_segment: string | null; business_description: string | null; has_avatar: boolean }>(`
    SELECT student.full_name AS student_full_name, class.id AS class_id, class.name AS class_name, business.id AS business_id, business.name AS business_name,
      business.segment AS business_segment, business.description AS business_description,
      student.instalab_avatar_data IS NOT NULL AS has_avatar
    FROM (SELECT $1::uuid AS student_id) current_student
    JOIN metalab_students student ON student.id = current_student.student_id
    LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id = current_student.student_id
    LEFT JOIN metalab_classes class ON class.id = assignment.class_id
    LEFT JOIN metalab_businesses business ON business.student_id = current_student.student_id
  `, [studentId]);
  const row = result.rows[0];
  return row ? { studentFullName: row.student_full_name, classId: row.class_id, className: row.class_name, businessId: row.business_id, businessName: row.business_name, businessSegment: row.business_segment, businessDescription: row.business_description, hasAvatar: row.has_avatar } : null;
}

async function listInstalabPosts(studentId: string, authorOnly = false, teacherView = false, limit = 100, offset = 0, responsibleTeacherId?: string, viewerTeacherId?: string): Promise<InstalabPost[]> {
  const result = await getPool().query<{
    id: string; student_id: string; class_id: string; author_name: string; business_name: string; business_segment: string; business_description: string; has_avatar: boolean; class_name: string; body: string;
    image_name: string | null; image_mime_type: string | null; image_size_bytes: number | null;
    created_at: Date | string; like_count: number | string; liked_by_me: boolean; comments: InstalabComment[] | null;
    teacher_rating_average: number | string | null; teacher_rating_count: number | string; teacher_stars: number | null;
  }>(`
    SELECT post.id, post.student_id, post.class_id, student.full_name AS author_name, COALESCE(business.name,student.full_name) AS business_name,
      COALESCE(business.segment,'Perfil pessoal') AS business_segment, COALESCE(business.description,'') AS business_description,
      student.instalab_avatar_data IS NOT NULL AS has_avatar, class.name AS class_name,
      post.body, post.image_name, post.image_mime_type, post.image_size_bytes, post.created_at,
      (SELECT COUNT(*) FROM metalab_instalab_likes likes WHERE likes.post_id = post.id) AS like_count,
      (SELECT ROUND(AVG(rating.stars)::numeric,1) FROM metalab_instalab_post_ratings rating
        JOIN metalab_teacher_accounts active_teacher ON active_teacher.id=rating.teacher_id AND active_teacher.account_state='active'
        WHERE rating.post_id=post.id) AS teacher_rating_average,
      (SELECT COUNT(*) FROM metalab_instalab_post_ratings rating
        JOIN metalab_teacher_accounts active_teacher ON active_teacher.id=rating.teacher_id AND active_teacher.account_state='active'
        WHERE rating.post_id=post.id) AS teacher_rating_count,
      (SELECT own.stars FROM metalab_instalab_post_ratings own
        JOIN metalab_teacher_accounts active_teacher ON active_teacher.id=own.teacher_id AND active_teacher.account_state='active'
        WHERE own.post_id=post.id AND own.teacher_id=$7::uuid) AS teacher_stars,
      CASE WHEN $3::boolean
        THEN EXISTS (SELECT 1 FROM metalab_instalab_likes mine WHERE mine.post_id = post.id AND mine.teacher_like = TRUE)
        ELSE EXISTS (SELECT 1 FROM metalab_instalab_likes mine WHERE mine.post_id = post.id AND mine.student_id = $1)
      END AS liked_by_me,
      COALESCE((
        SELECT json_agg(comment_row ORDER BY comment_row."createdAt" ASC)
        FROM (
          SELECT comment.id, comment.student_id AS "studentId", COALESCE(commenter.full_name, comment.author_name) AS "authorName",
            commenter_business.name AS "authorBusinessName", COALESCE(commenter.instalab_avatar_data IS NOT NULL, FALSE) AS "hasAvatar",
            comment.author_role AS "authorRole", comment.body, comment.created_at AS "createdAt"
          FROM metalab_instalab_comments comment
          LEFT JOIN metalab_students commenter ON commenter.id = comment.student_id AND commenter.password_hash IS NOT NULL
          LEFT JOIN metalab_businesses commenter_business ON commenter_business.student_id = commenter.id
          WHERE comment.post_id = post.id AND (comment.student_id IS NULL OR commenter.id IS NOT NULL) ORDER BY comment.created_at DESC LIMIT 30
        ) comment_row
      ), '[]'::json) AS comments
    FROM metalab_instalab_posts post
    JOIN metalab_students student ON student.id = post.student_id AND student.password_hash IS NOT NULL
      AND ($3::boolean = TRUE OR student.archived_at IS NULL)
    LEFT JOIN metalab_businesses business ON business.id = post.business_id
    JOIN metalab_classes class ON class.id = post.class_id
    WHERE ($3::boolean = TRUE OR post.class_id = (SELECT assignment.class_id FROM metalab_student_class_assignments assignment WHERE assignment.student_id = $1))
      AND ($2::boolean = FALSE OR post.student_id = $1)
      AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes owned_class WHERE owned_class.id=post.class_id AND owned_class.responsible_teacher_id=$6))
    ORDER BY post.created_at DESC LIMIT CASE WHEN $3::boolean THEN NULL::integer ELSE $4::integer END
    OFFSET CASE WHEN $3::boolean THEN 0 ELSE $5::integer END
  `, [studentId, authorOnly, teacherView, limit, offset, responsibleTeacherId??null, viewerTeacherId??null]);
  return result.rows.map(row => ({
    id: row.id, studentId: row.student_id, classId: row.class_id, authorName: row.author_name, businessName: row.business_name,
    businessSegment: row.business_segment, businessDescription: row.business_description, hasAvatar: row.has_avatar, className: row.class_name,
    body: row.body, imageName: row.image_name, imageMimeType: row.image_mime_type,
    imageSizeBytes: row.image_size_bytes === null ? null : Number(row.image_size_bytes),
    createdAt: toIso(row.created_at), likeCount: Number(row.like_count), likedByMe: row.liked_by_me,
    teacherRatingAverage: row.teacher_rating_average === null ? null : Number(row.teacher_rating_average),
    teacherRatingCount: Number(row.teacher_rating_count), teacherStars: row.teacher_stars,
    isMine: row.student_id === studentId, comments: row.comments ?? []
  }));
}

export async function listStudentInstalabPosts(studentId: string, limit = 100, offset = 0, authorOnly = false) { return listInstalabPosts(studentId, authorOnly, false, limit, offset); }
export async function countStudentInstalabPosts(studentId: string, authorOnly = false) {
  const result = await getPool().query<{ total: number | string }>(`
    SELECT COUNT(*) AS total FROM metalab_instalab_posts post
    JOIN metalab_student_class_assignments assignment ON assignment.student_id = $1 AND assignment.class_id = post.class_id
    JOIN metalab_students student ON student.id = post.student_id AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
    WHERE ($2::boolean = FALSE OR post.student_id = $1)
  `, [studentId, authorOnly]);
  return Number(result.rows[0]?.total ?? 0);
}
export async function listTeacherInstalabPostsForStudent(studentId: string) { return listInstalabPosts(studentId, true, true); }
export async function listTeacherInstalabPosts(responsibleTeacherId?: string, viewerTeacherId?: string) { return listInstalabPosts('00000000-0000-0000-0000-000000000000', false, true, 100, 0, responsibleTeacherId, viewerTeacherId); }

export async function getStudentInstalabSponsoredAd(studentId: string) {
  return transaction(async client => {
    const viewer = await client.query<{ class_id: string }>(`SELECT assignment.class_id FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$1`, [studentId]);
    if (!viewer.rows[0]) return null;
    const setting = await client.query<{ timezone_name: string }>(`SELECT timezone_name FROM metalab_instalab_economy_settings WHERE singleton=TRUE`);
    const timezoneName = setting.rows[0]?.timezone_name || 'America/Sao_Paulo';
    const now = await client.query<{ day: string }>(`SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS day`, [timezoneName]);
    const day = now.rows[0].day;
    const alreadyServed = await client.query<{ id: string; student_id: string; class_id: string; caption: string; business_name: string; author_name: string; image_mime_type: string | null; source_post_id: string | null; starts_at: Date | string; ends_at: Date | string }>(`
      SELECT campaign.id,campaign.student_id,campaign.class_id,campaign.caption,business.name AS business_name,student.full_name AS author_name,
        COALESCE(campaign.image_mime_type,source.image_mime_type) AS image_mime_type,campaign.source_post_id,campaign.starts_at,campaign.paid_through AS ends_at
      FROM metalab_instalab_campaign_impressions impression
      JOIN metalab_instalab_campaigns campaign ON campaign.id=impression.campaign_id
      JOIN metalab_businesses business ON business.student_id=campaign.student_id
      JOIN metalab_students student ON student.id=campaign.student_id AND student.archived_at IS NULL
      LEFT JOIN metalab_instalab_posts source ON source.id=campaign.source_post_id
      WHERE impression.student_id=$1 AND impression.impression_day=$2::date AND campaign.class_id=$3
        AND campaign.status='active' AND campaign.paid_through>NOW()
      ORDER BY impression.created_at DESC LIMIT 1
    `, [studentId, day, viewer.rows[0].class_id]);
    const priorAd = alreadyServed.rows[0];
    if (priorAd) return { id: priorAd.id, studentId: priorAd.student_id, classId: priorAd.class_id, businessName: priorAd.business_name, authorName: priorAd.author_name, caption: priorAd.caption, imageMimeType: priorAd.image_mime_type, sourcePostId: priorAd.source_post_id, startsAt: toIso(priorAd.starts_at), endsAt: toIso(priorAd.ends_at) };
    const candidate = await client.query<{ id: string; student_id: string; class_id: string; caption: string; business_name: string; author_name: string; image_mime_type: string | null; source_post_id: string | null; starts_at: Date | string; ends_at: Date | string }>(`
      SELECT campaign.id,campaign.student_id,campaign.class_id,campaign.caption,business.name AS business_name,student.full_name AS author_name,
        COALESCE(campaign.image_mime_type,source.image_mime_type) AS image_mime_type,campaign.source_post_id,campaign.starts_at,campaign.paid_through AS ends_at
      FROM metalab_instalab_campaigns campaign
      JOIN metalab_businesses business ON business.student_id=campaign.student_id
      JOIN metalab_students student ON student.id=campaign.student_id AND student.archived_at IS NULL
      LEFT JOIN metalab_instalab_posts source ON source.id=campaign.source_post_id
      WHERE campaign.class_id=$1 AND campaign.student_id<>$2 AND campaign.status='active'
        AND campaign.paid_through>NOW()
        AND NOT EXISTS (SELECT 1 FROM metalab_instalab_campaign_impressions seen WHERE seen.campaign_id=campaign.id AND seen.student_id=$2 AND seen.impression_day=$3::date)
      ORDER BY (SELECT COUNT(*) FROM metalab_instalab_campaign_impressions count_row WHERE count_row.campaign_id=campaign.id) ASC,campaign.starts_at ASC
      LIMIT 1 FOR UPDATE OF campaign SKIP LOCKED
    `, [viewer.rows[0].class_id, studentId, day]);
    const ad = candidate.rows[0];
    if (!ad) return null;
    await client.query(`INSERT INTO metalab_instalab_campaign_impressions(campaign_id,student_id,impression_day) VALUES($1,$2,$3::date) ON CONFLICT DO NOTHING`, [ad.id, studentId, day]);
    return { id: ad.id, studentId: ad.student_id, classId: ad.class_id, businessName: ad.business_name, authorName: ad.author_name, caption: ad.caption, imageMimeType: ad.image_mime_type, sourcePostId: ad.source_post_id, startsAt: toIso(ad.starts_at), endsAt: toIso(ad.ends_at) };
  });
}

export async function getStudentInstalabCampaignImage(campaignId: string, studentId: string) {
  const result = await getPool().query<{ image_data: Buffer; image_mime_type: string; image_name: string | null }>(`
    SELECT COALESCE(campaign.image_data,post.image_data) AS image_data,
      COALESCE(campaign.image_mime_type,post.image_mime_type) AS image_mime_type,
      COALESCE(campaign.image_name,post.image_name) AS image_name
    FROM metalab_instalab_campaigns campaign
    LEFT JOIN metalab_instalab_posts post ON post.id=campaign.source_post_id
    WHERE campaign.id=$1 AND campaign.status='active' AND campaign.paid_through>NOW()
      AND campaign.class_id=(SELECT assignment.class_id FROM metalab_student_class_assignments assignment WHERE assignment.student_id=$2)
      AND COALESCE(campaign.image_data,post.image_data) IS NOT NULL
  `, [campaignId, studentId]);
  return result.rows[0] ?? null;
}

export async function createInstalabPost(input: { studentId: string; body: string; imageName: string | null; imageMimeType: string | null; imageData: Buffer | null; requestId: string }) {
  return transaction(async client => {
    await client.query("SELECT set_config('metalab.actor_role','student',true)");
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 731902))', [input.studentId]);
    const prior = await client.query<{ id: string; reward: number | string | null; balance: number | string }>(`
      SELECT post.id, reward.amount AS reward,
        (SELECT COALESCE(SUM(amount),0) FROM metalab_instalab_wallet_entries WHERE student_id = post.student_id) AS balance
      FROM metalab_instalab_posts post
      LEFT JOIN metalab_instalab_wallet_entries reward ON reward.post_id = post.id AND reward.entry_type = 'post_reward'
      WHERE post.student_id = $1 AND post.creation_request_id = $2
    `, [input.studentId, input.requestId]);
    if (prior.rows[0]) return { id: prior.rows[0].id, reward: Number(prior.rows[0].reward ?? 0), balance: Number(prior.rows[0].balance), duplicate: true };

    const postId = randomUUID();
    const result = await client.query<{ id: string }>(`
      INSERT INTO metalab_instalab_posts
        (id, class_id, student_id, business_id, body, image_name, image_mime_type, image_size_bytes, image_data, creation_request_id)
      SELECT $1, assignment.class_id, student.id, business.id, $2, $3, $4, $5, $6, $8
      FROM metalab_students student
      JOIN metalab_student_class_assignments assignment ON assignment.student_id = student.id
      LEFT JOIN metalab_businesses business ON business.student_id = student.id
      WHERE student.id = $7 AND student.archived_at IS NULL
      RETURNING id
    `, [postId, input.body, input.imageName, input.imageMimeType, input.imageData?.byteLength ?? null, input.imageData, input.studentId, input.requestId]);
    if (!result.rows[0]) return null;

    const settings = await client.query<{ timezone_name: string; post_reward: number; daily_reward_cap: number }>(`
      SELECT timezone_name, post_reward, daily_reward_cap
      FROM metalab_instalab_economy_settings WHERE singleton = TRUE
    `);
    const policy = settings.rows[0];
    let reward = 0;
    if (policy) {
      const localDate = await client.query<{ local_date: string }>(`SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS local_date`, [policy.timezone_name]);
      const date = localDate.rows[0].local_date;
      const fingerprintInput = input.imageData?.byteLength ? input.imageData : Buffer.from(input.body.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR'));
      const fingerprint = createHash('sha256').update(fingerprintInput).digest('hex');
      const claim = await client.query(`INSERT INTO metalab_instalab_daily_content_claims(id,student_id,post_id,local_activity_date,content_fingerprint) VALUES($1,$2,$3,$4::date,$5) ON CONFLICT(student_id,local_activity_date,content_fingerprint) DO NOTHING RETURNING id`, [randomUUID(), input.studentId, postId, date, fingerprint]);
      if (!claim.rows[0]) {
        await client.query(`INSERT INTO metalab_instalab_economy_security_events(student_id,class_id,event_type,operation_key,details) VALUES($1,(SELECT class_id FROM metalab_instalab_posts WHERE id=$2),'duplicate_content_suppressed',$3,jsonb_build_object('postId',$2,'fingerprintPrefix',$4::text)) ON CONFLICT(student_id,operation_key) DO NOTHING`, [input.studentId, postId, input.requestId, fingerprint.slice(0, 12)]);
        await client.query(`SELECT metalab_record_student_activity($1,'instalab.duplicate_suppressed','instalab_post',$2,jsonb_build_object('contentRewarded',false),'metalab_instalab_economy_security_events',$3,(SELECT class_id FROM metalab_instalab_posts WHERE id=$2),'student')`, [input.studentId, postId, input.requestId]);
      }
      const [countResult, earnedResult] = await Promise.all([
        client.query<{ count: number | string }>(`SELECT COUNT(*) AS count FROM metalab_instalab_daily_content_claims WHERE student_id = $1 AND local_activity_date = $2::date`, [input.studentId, date]),
        client.query<{ earned: number | string }>(`SELECT COALESCE(SUM(amount),0) AS earned FROM metalab_instalab_wallet_entries WHERE student_id = $1 AND entry_type = 'post_reward' AND local_activity_date = $2::date`, [input.studentId, date])
      ]);
      const ordinal = Number(countResult.rows[0].count);
      reward = claim.rows[0] ? rewardForValidPost(Number(earnedResult.rows[0].earned), { postReward: policy.post_reward, dailyRewardCap: policy.daily_reward_cap }) : 0;
      if (reward > 0) await client.query(`
        INSERT INTO metalab_instalab_wallet_entries(id, student_id, amount, entry_type, description, operation_key, post_id, local_activity_date)
        VALUES ($1,$2,$3,'post_reward',$4,$5,$6,$7::date)
        ON CONFLICT (operation_key) DO NOTHING
      `, [randomUUID(), input.studentId, reward, ordinal === 1 ? 'Primeira publicação válida do dia' : `Publicação válida nº ${ordinal} do dia`, `post-reward:${postId}`, postId, date]);
    }
    const balanceResult = await client.query<{ balance: number | string }>(`SELECT COALESCE(SUM(amount),0) AS balance FROM metalab_instalab_wallet_entries WHERE student_id = $1`, [input.studentId]);
    return { id: postId, reward, balance: Number(balanceResult.rows[0].balance), duplicate: false };
  });
}

export async function getStudentInstalabImage(postId: string, studentId: string, teacher = false, responsibleTeacherId?: string) {
  const result = await getPool().query<{ image_data: Buffer; image_mime_type: string; image_name: string }>(`
    SELECT post.image_data, post.image_mime_type, post.image_name
    FROM metalab_instalab_posts post
    WHERE post.id = $1 AND post.image_data IS NOT NULL
      AND ($3::boolean = TRUE OR post.class_id = (SELECT assignment.class_id FROM metalab_student_class_assignments assignment WHERE assignment.student_id = $2))
      AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes owned_class WHERE owned_class.id=post.class_id AND owned_class.responsible_teacher_id=$4))
  `, [postId, studentId, teacher, responsibleTeacherId??null]);
  return result.rows[0] ?? null;
}

export async function getInstalabAvatar(targetStudentId: string, viewerStudentId?: string, responsibleTeacherId?: string) {
  const result = await getPool().query<{ image_data: Buffer; image_mime_type: string }>(`
    SELECT target.instalab_avatar_data AS image_data, target.instalab_avatar_mime_type AS image_mime_type
    FROM metalab_students target
    WHERE target.id = $1 AND target.instalab_avatar_data IS NOT NULL
      AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM metalab_student_class_assignments viewer_assignment
        JOIN metalab_student_class_assignments target_assignment ON target_assignment.class_id = viewer_assignment.class_id
        WHERE viewer_assignment.student_id = $2 AND target_assignment.student_id = target.id
      ))
      AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_student_class_assignments assignment JOIN metalab_classes classroom ON classroom.id=assignment.class_id WHERE assignment.student_id=target.id AND classroom.responsible_teacher_id=$3))
  `, [targetStudentId, viewerStudentId ?? null,responsibleTeacherId??null]);
  return result.rows[0] ?? null;
}

export async function saveInstalabAvatar(studentId: string, imageData: Buffer, mimeType: string) {
  return transaction(async client => {
    const result = await client.query<{ id: string; size_bytes: number }>(`
      UPDATE metalab_students SET instalab_avatar_data = $2, instalab_avatar_mime_type = $3,
        instalab_avatar_size_bytes = $4, instalab_avatar_updated_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND archived_at IS NULL RETURNING id, instalab_avatar_size_bytes AS size_bytes
    `, [studentId, imageData, mimeType, imageData.byteLength]);
    if (!result.rows[0]) return false;
    const history = await client.query<{ installed: boolean }>(`SELECT to_regclass('public.metalab_student_activity_events') IS NOT NULL AS installed`);
    if (history.rows[0]?.installed) {
      await client.query(`
        INSERT INTO metalab_student_activity_events
          (student_id, actor_student_id, class_id, occurred_at, actor_role, event_type, entity_type, entity_id, payload, source_table, source_row_id)
        SELECT $1, $1, assignment.class_id, NOW(), 'student', 'instalab.avatar_updated', 'student', $1::TEXT,
          jsonb_build_object('mimeType', $2::text, 'sizeBytes', $3::integer), 'metalab_students', $1::TEXT || ':avatar:' || extract(epoch from clock_timestamp())::TEXT
        FROM (SELECT 1) one
        LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id = $1
      `, [studentId, mimeType, imageData.byteLength]);
    }
    return true;
  });
}

export async function removeInstalabAvatar(studentId: string) {
  return transaction(async client => {
    const result = await client.query<{ id: string }>(`
      UPDATE metalab_students SET instalab_avatar_data = NULL, instalab_avatar_mime_type = NULL,
        instalab_avatar_size_bytes = NULL, instalab_avatar_updated_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND instalab_avatar_data IS NOT NULL AND archived_at IS NULL RETURNING id
    `, [studentId]);
    if (!result.rows[0]) return false;
    const history = await client.query<{ installed: boolean }>(`SELECT to_regclass('public.metalab_student_activity_events') IS NOT NULL AS installed`);
    if (history.rows[0]?.installed) {
      await client.query(`
        INSERT INTO metalab_student_activity_events
          (student_id, actor_student_id, class_id, occurred_at, actor_role, event_type, entity_type, entity_id, payload, source_table, source_row_id)
        SELECT $1, $1, assignment.class_id, NOW(), 'student', 'instalab.avatar_removed', 'student', $1::TEXT,
          '{}'::JSONB, 'metalab_students', $1::TEXT || ':avatar-removed:' || extract(epoch from clock_timestamp())::TEXT
        FROM (SELECT 1) one
        LEFT JOIN metalab_student_class_assignments assignment ON assignment.student_id = $1
      `, [studentId]);
    }
    return true;
  });
}

export async function setInstalabLike(postId: string, studentId: string, liked: boolean) {
  let reward = 0;
  let balance: number | null = null;
  if (liked) {
    await transaction(async client => {
      await client.query("SELECT set_config('metalab.actor_role','student',true)");
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 731902))', [studentId]);
      const inserted = await client.query<{ post_id: string }>(`
        INSERT INTO metalab_instalab_likes (post_id, student_id)
        SELECT post.id, $2 FROM metalab_instalab_posts post
        JOIN metalab_student_class_assignments assignment ON assignment.class_id = post.class_id AND assignment.student_id = $2
        WHERE post.id = $1
        ON CONFLICT (post_id, student_id) WHERE student_id IS NOT NULL DO NOTHING
        RETURNING post_id
      `, [postId, studentId]);
      const postOwner = inserted.rows[0] ? await client.query<{ student_id: string }>('SELECT student_id FROM metalab_instalab_posts WHERE id=$1', [postId]) : null;
      if (postOwner?.rows[0] && postOwner.rows[0].student_id !== studentId) {
        const policy = await client.query<{ timezone_name: string; like_reward: number; daily_like_reward_limit: number; daily_reward_cap: number }>(`SELECT timezone_name,like_reward,daily_like_reward_limit,daily_reward_cap FROM metalab_instalab_economy_settings WHERE singleton=TRUE`);
        const settings = policy.rows[0];
        if (settings) {
          const dayResult = await client.query<{ local_date: string }>(`SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS local_date`, [settings.timezone_name]);
          const day = dayResult.rows[0].local_date;
          const firstLike = await client.query(`INSERT INTO metalab_instalab_like_reward_claims(student_id,post_id,local_activity_date) VALUES($1,$2,$3::date) ON CONFLICT(student_id,post_id) DO NOTHING RETURNING post_id`, [studentId, postId, day]);
          const [earned, count] = await Promise.all([
            client.query<{ total: number | string }>(`SELECT COALESCE(SUM(amount),0) AS total FROM metalab_instalab_wallet_entries WHERE student_id=$1 AND entry_type IN ('post_reward','like_reward','comment_reward') AND local_activity_date=$2::date`, [studentId, day]),
            client.query<{ total: number | string }>(`SELECT COUNT(*) AS total FROM metalab_instalab_wallet_entries WHERE student_id=$1 AND entry_type='like_reward' AND local_activity_date=$2::date`, [studentId, day])
          ]);
          if (firstLike.rows[0] && Number(count.rows[0].total) < settings.daily_like_reward_limit) {
            reward = rewardForEligibleInteraction(settings.like_reward, Number(earned.rows[0].total), settings.daily_reward_cap);
            if (reward > 0) await client.query(`INSERT INTO metalab_instalab_wallet_entries(id,student_id,amount,entry_type,description,operation_key,post_id,local_activity_date) VALUES($1,$2,$3,'like_reward','Curtida em publicação de outro aluno',$4,$5,$6::date) ON CONFLICT(operation_key) DO NOTHING`, [randomUUID(), studentId, reward, `like-reward:${postId}:${studentId}`, postId, day]);
          }
        }
      }
      const wallet = await client.query<{ balance: number | string }>(`SELECT COALESCE(SUM(amount),0) AS balance FROM metalab_instalab_wallet_entries WHERE student_id=$1`, [studentId]);
      balance = Number(wallet.rows[0].balance);
    });
  } else {
    await getPool().query(`
      DELETE FROM metalab_instalab_likes likes USING metalab_instalab_posts post
      WHERE likes.post_id = post.id AND likes.post_id = $1 AND likes.student_id = $2
        AND post.class_id = (SELECT assignment.class_id FROM metalab_student_class_assignments assignment WHERE assignment.student_id = $2)
    `, [postId, studentId]);
  }
  const result = await getPool().query<{ like_count: number | string; liked_by_me: boolean }>(`
    SELECT COUNT(likes.student_id) AS like_count, BOOL_OR(likes.student_id = $2) AS liked_by_me
    FROM metalab_instalab_posts post
    JOIN metalab_student_class_assignments assignment ON assignment.student_id = $2 AND assignment.class_id = post.class_id
    LEFT JOIN metalab_instalab_likes likes ON likes.post_id = post.id
    WHERE post.id = $1 GROUP BY post.id
  `, [postId, studentId]);
  return result.rows[0] ? { likeCount: Number(result.rows[0].like_count), likedByMe: result.rows[0].liked_by_me === true, reward, balance } : null;
}

export async function createInstalabComment(postId: string, studentId: string, body: string) {
  return transaction(async client => {
    await client.query("SELECT set_config('metalab.actor_role','student',true)");
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 731902))', [studentId]);
    const duplicate = await client.query<{ id: string }>(`SELECT comment.id FROM metalab_instalab_comments comment JOIN metalab_instalab_posts post ON post.id=comment.post_id JOIN metalab_student_class_assignments assignment ON assignment.student_id=$2 AND assignment.class_id=post.class_id WHERE comment.post_id=$1 AND comment.student_id=$2 AND lower(regexp_replace(trim(comment.body),'\\s+',' ','g'))=lower(regexp_replace(trim($3),'\\s+',' ','g')) ORDER BY comment.created_at DESC LIMIT 1`, [postId, studentId, body]);
    if (duplicate.rows[0]) return { id: duplicate.rows[0].id, reward: 0, balance: null, duplicate: true };
    const result = await client.query<{ id: string }>(`
      INSERT INTO metalab_instalab_comments (id, post_id, student_id, author_role, author_name, body)
      SELECT $1, post.id, student.id, 'student', student.full_name, $3 FROM metalab_instalab_posts post
      JOIN metalab_students student ON student.id = $2
      JOIN metalab_student_class_assignments assignment ON assignment.class_id = post.class_id AND assignment.student_id = $2
      WHERE post.id = $4
      RETURNING id
    `, [randomUUID(), studentId, body, postId]);
    if (!result.rows[0]) return null;
    let reward = 0;
    const postOwner = await client.query<{ student_id: string }>('SELECT student_id FROM metalab_instalab_posts WHERE id=$1', [postId]);
    if (postOwner.rows[0]?.student_id !== studentId) {
      const policy = await client.query<{ timezone_name: string; comment_reward: number; daily_comment_reward_limit: number; daily_reward_cap: number }>(`SELECT timezone_name,comment_reward,daily_comment_reward_limit,daily_reward_cap FROM metalab_instalab_economy_settings WHERE singleton=TRUE`);
      const settings = policy.rows[0];
      if (settings) {
        const dayResult = await client.query<{ local_date: string }>(`SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS local_date`, [settings.timezone_name]);
        const day = dayResult.rows[0].local_date;
        const [earned, count, claimed] = await Promise.all([
          client.query<{ total: number | string }>(`SELECT COALESCE(SUM(amount),0) AS total FROM metalab_instalab_wallet_entries WHERE student_id=$1 AND entry_type IN ('post_reward','like_reward','comment_reward') AND local_activity_date=$2::date`, [studentId, day]),
          client.query<{ total: number | string }>(`SELECT COUNT(*) AS total FROM metalab_instalab_wallet_entries WHERE student_id=$1 AND entry_type='comment_reward' AND local_activity_date=$2::date`, [studentId, day]),
          client.query(`SELECT 1 FROM metalab_instalab_wallet_entries WHERE student_id=$1 AND post_id=$2 AND entry_type='comment_reward' AND local_activity_date=$3::date LIMIT 1`, [studentId, postId, day])
        ]);
        if (!claimed.rows[0] && Number(count.rows[0].total) < settings.daily_comment_reward_limit) {
          reward = rewardForEligibleInteraction(settings.comment_reward, Number(earned.rows[0].total), settings.daily_reward_cap);
          if (reward > 0) await client.query(`INSERT INTO metalab_instalab_wallet_entries(id,student_id,amount,entry_type,description,operation_key,post_id,local_activity_date) VALUES($1,$2,$3,'comment_reward','Comentário em publicação de outro aluno',$4,$5,$6::date) ON CONFLICT(operation_key) DO NOTHING`, [randomUUID(), studentId, reward, `comment-reward:${studentId}:${postId}:${day}`, postId, day]);
        }
      }
    }
    const wallet = await client.query<{ balance: number | string }>(`SELECT COALESCE(SUM(amount),0) AS balance FROM metalab_instalab_wallet_entries WHERE student_id=$1`, [studentId]);
    return { id: result.rows[0].id, reward, balance: Number(wallet.rows[0].balance), duplicate: false };
  });
}

export async function deleteInstalabPost(postId: string, studentId: string) {
  const result = await transaction(async client=>{await client.query("SELECT set_config('metalab.actor_role','student',true)");return client.query(`DELETE FROM metalab_instalab_posts WHERE id = $1 AND student_id = $2 RETURNING id`, [postId, studentId]);});
  return Boolean(result.rowCount);
}

export async function updateInstalabPost(input: { postId: string; studentId: string; body: string; imageName: string | null; imageMimeType: string | null; imageData: Buffer | null; removeImage: boolean }) {
  const result = await getPool().query(`
    UPDATE metalab_instalab_posts post SET
      body = $3,
      image_name = CASE WHEN $7 THEN NULL WHEN $5::bytea IS NOT NULL THEN $4 ELSE post.image_name END,
      image_mime_type = CASE WHEN $7 THEN NULL WHEN $5::bytea IS NOT NULL THEN $6 ELSE post.image_mime_type END,
      image_size_bytes = CASE WHEN $7 THEN NULL WHEN $5::bytea IS NOT NULL THEN octet_length($5::bytea) ELSE post.image_size_bytes END,
      image_data = CASE WHEN $7 THEN NULL WHEN $5::bytea IS NOT NULL THEN $5 ELSE post.image_data END
    WHERE post.id = $1 AND post.student_id = $2
      AND EXISTS (SELECT 1 FROM metalab_student_class_assignments assignment WHERE assignment.student_id = post.student_id AND assignment.class_id = post.class_id)
      AND (length(trim($3)) > 0 OR (CASE WHEN $7 THEN NULL::bytea WHEN $5::bytea IS NOT NULL THEN $5 ELSE post.image_data END) IS NOT NULL)
    RETURNING post.id
  `, [input.postId, input.studentId, input.body, input.imageName, input.imageData, input.imageMimeType, input.removeImage]);
  return Boolean(result.rowCount);
}

export async function updateTeacherInstalabPost(input: { postId: string; body: string; imageName: string | null; imageMimeType: string | null; imageData: Buffer | null; removeImage: boolean; responsibleTeacherId?: string }) {
  const result = await transaction(async client=>{
    await client.query("SELECT set_config('metalab.actor_role','teacher',true)");
    return client.query(`
    UPDATE metalab_instalab_posts post SET
      body = $2,
      image_name = CASE WHEN $6 THEN NULL WHEN $4::bytea IS NOT NULL THEN $3 ELSE post.image_name END,
      image_mime_type = CASE WHEN $6 THEN NULL WHEN $4::bytea IS NOT NULL THEN $5 ELSE post.image_mime_type END,
      image_size_bytes = CASE WHEN $6 THEN NULL WHEN $4::bytea IS NOT NULL THEN octet_length($4::bytea) ELSE post.image_size_bytes END,
      image_data = CASE WHEN $6 THEN NULL WHEN $4::bytea IS NOT NULL THEN $4 ELSE post.image_data END
    WHERE post.id = $1
      AND ($7::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=post.class_id AND class.responsible_teacher_id=$7))
      AND (length(trim($2)) > 0 OR (CASE WHEN $6 THEN NULL::bytea WHEN $4::bytea IS NOT NULL THEN $4 ELSE post.image_data END) IS NOT NULL)
    RETURNING post.id
  `, [input.postId, input.body, input.imageName, input.imageData, input.imageMimeType, input.removeImage, input.responsibleTeacherId??null]);
  });
  return Boolean(result.rowCount);
}

export async function deleteTeacherInstalabPost(postId: string, responsibleTeacherId?: string) {
  const result = await transaction(async client=>{await client.query("SELECT set_config('metalab.actor_role','teacher',true)");return client.query(`DELETE FROM metalab_instalab_posts post WHERE post.id = $1 AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=post.class_id AND class.responsible_teacher_id=$2)) RETURNING post.id`, [postId,responsibleTeacherId??null]);});
  return Boolean(result.rowCount);
}

export async function createTeacherInstalabComment(postId: string, body: string, responsibleTeacherId?: string) {
  const result = await getPool().query<{ id: string }>(`
    INSERT INTO metalab_instalab_comments (id, post_id, student_id, author_role, author_name, body)
    SELECT $1, post.id, NULL, 'teacher', 'Professor', $3 FROM metalab_instalab_posts post WHERE post.id = $2 AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=post.class_id AND class.responsible_teacher_id=$4))
    RETURNING id
  `, [randomUUID(), postId, body, responsibleTeacherId??null]);
  return result.rows[0]?.id ?? null;
}

export async function deleteTeacherInstalabComment(commentId: string, responsibleTeacherId?: string) {
  const result = await transaction(async client=>{await client.query("SELECT set_config('metalab.actor_role','teacher',true)");return client.query(`DELETE FROM metalab_instalab_comments comment USING metalab_instalab_posts post WHERE comment.id = $1 AND post.id=comment.post_id AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=post.class_id AND class.responsible_teacher_id=$2)) RETURNING comment.id`, [commentId,responsibleTeacherId??null]);});
  return Boolean(result.rowCount);
}

export async function setTeacherInstalabLike(postId: string, liked: boolean, responsibleTeacherId?: string) {
  const exists = await getPool().query<{ exists: boolean }>(`SELECT EXISTS (SELECT 1 FROM metalab_instalab_posts post WHERE post.id = $1 AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM metalab_classes class WHERE class.id=post.class_id AND class.responsible_teacher_id=$2))) AS exists`, [postId,responsibleTeacherId??null]);
  if (!exists.rows[0]?.exists) return null;
  if (liked) {
    await getPool().query(`INSERT INTO metalab_instalab_likes (post_id, student_id, teacher_like) SELECT id, NULL, TRUE FROM metalab_instalab_posts WHERE id = $1 ON CONFLICT DO NOTHING`, [postId]);
  } else {
    await getPool().query('DELETE FROM metalab_instalab_likes WHERE post_id = $1 AND teacher_like = TRUE', [postId]);
  }
  const result = await getPool().query<{ like_count: number | string }>('SELECT COUNT(*) AS like_count FROM metalab_instalab_likes WHERE post_id = $1', [postId]);
  return Number(result.rows[0]?.like_count ?? 0);
}

export async function getTeacherStudent(studentId: string, responsibleTeacherId?: string) {
  const result = await getPool().query<{
    id: string; full_name: string; email: string; birth_date: Date | string;
    created_at: Date | string;
  }>(`
    SELECT id, full_name, email, birth_date, created_at
    FROM metalab_students student WHERE student.id = $1 AND student.archived_at IS NULL AND student.password_hash IS NOT NULL
      AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM metalab_student_class_assignments assignment JOIN metalab_classes class ON class.id=assignment.class_id WHERE assignment.student_id=student.id AND class.responsible_teacher_id=$2))
  `, [studentId, responsibleTeacherId ?? null]);
  const row = result.rows[0];
  return row ? {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    birthDate: row.birth_date instanceof Date
      ? row.birth_date.toISOString().slice(0, 10)
      : String(row.birth_date).slice(0, 10),
    createdAt: toIso(row.created_at)
  } : null;
}

export async function archiveTeacherStudent(studentId: string, responsibleTeacherId?: string) {
  return transaction(async client => {
    await client.query("SELECT set_config('metalab.actor_role','teacher',true)");
    const archived = await client.query(`
      UPDATE metalab_students
      SET archived_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND archived_at IS NULL AND password_hash IS NOT NULL
        AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM metalab_student_class_assignments assignment JOIN metalab_classes class ON class.id=assignment.class_id WHERE assignment.student_id=metalab_students.id AND class.responsible_teacher_id=$2))
      RETURNING id
    `, [studentId, responsibleTeacherId ?? null]);
    if (!archived.rowCount) return false;

    await client.query(`
      UPDATE metalab_student_sessions
      SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE student_id = $1 AND revoked_at IS NULL
    `, [studentId]);
    return true;
  });
}

export async function restoreTeacherStudent(studentId: string, responsibleTeacherId?: string) {
  const restored = await transaction(async client=>{
    await client.query("SELECT set_config('metalab.actor_role','teacher',true)");
    return client.query(`
    UPDATE metalab_students student
    SET archived_at = NULL, updated_at = NOW()
    WHERE student.id = $1 AND student.archived_at IS NOT NULL AND student.password_hash IS NOT NULL
      AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM metalab_student_class_assignments assignment JOIN metalab_classes class ON class.id=assignment.class_id WHERE assignment.student_id=student.id AND class.responsible_teacher_id=$2))
      AND NOT EXISTS (
        SELECT 1 FROM metalab_students active
        WHERE active.id <> student.id AND active.archived_at IS NULL AND active.password_hash IS NOT NULL
          AND LOWER(active.email) = LOWER(student.email)
          AND active.birth_date = student.birth_date
      )
    RETURNING student.id
  `, [studentId, responsibleTeacherId ?? null]);
  });
  return Boolean(restored.rowCount);
}

export async function getBusiness(studentId: string) {
  const result = await getPool().query<BusinessRow>(`
    SELECT id, name, segment, description, main_offering, target_audience,
           differentiator, primary_color, updated_at
    FROM metalab_businesses
    WHERE student_id = $1
  `, [studentId]);
  return result.rows[0] ? mapBusiness(result.rows[0]) : null;
}

export async function upsertBusiness(studentId: string, input: BusinessInput) {
  const result = await getPool().query<BusinessRow>(`
    INSERT INTO metalab_businesses
      (id, student_id, name, segment, description, main_offering,
       target_audience, differentiator, primary_color)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (student_id) DO UPDATE SET
      name = EXCLUDED.name,
      segment = EXCLUDED.segment,
      description = EXCLUDED.description,
      main_offering = EXCLUDED.main_offering,
      target_audience = EXCLUDED.target_audience,
      differentiator = EXCLUDED.differentiator,
      primary_color = EXCLUDED.primary_color,
      updated_at = NOW()
    RETURNING id, name, segment, description, main_offering, target_audience,
              differentiator, primary_color, updated_at
  `, [randomUUID(), studentId, input.name, input.segment, input.description,
    input.mainOffering, input.targetAudience, input.differentiator, input.primaryColor]);
  return mapBusiness(result.rows[0]);
}

export async function getMissionAttempts(studentId: string) {
  const result = await getPool().query<MissionRow>(`
    SELECT mission_id, status, answer, evidence, feedback, attempt_count,
           updated_at, completed_at
    FROM metalab_mission_progress
    WHERE student_id = $1
    ORDER BY updated_at DESC
  `, [studentId]);
  return result.rows.map(mapMission);
}

export async function getMissionAttempt(studentId: string, missionId: string) {
  const result = await getPool().query<MissionRow>(`
    SELECT mission_id, status, answer, evidence, feedback, attempt_count,
           updated_at, completed_at
    FROM metalab_mission_progress
    WHERE student_id = $1 AND mission_id = $2
  `, [studentId, missionId]);
  return result.rows[0] ? mapMission(result.rows[0]) : null;
}

export async function saveMissionAttempt(input: {
  studentId: string;
  missionId: string;
  status: MissionStatus;
  answer: unknown;
  evidence: Record<string, string | number | boolean>;
  feedback: string;
}) {
  const result = await getPool().query<MissionRow>(`
    INSERT INTO metalab_mission_progress
      (id, student_id, mission_id, status, answer, evidence, feedback, completed_at)
    VALUES ($1, $2, $3, $4::text, $5::JSONB, $6::JSONB, $7,
      CASE WHEN $4 = 'completed' THEN NOW() ELSE NULL END)
    ON CONFLICT (student_id, mission_id) DO UPDATE SET
      status = CASE
        WHEN metalab_mission_progress.status = 'completed' THEN 'completed'
        ELSE EXCLUDED.status
      END,
      answer = EXCLUDED.answer,
      evidence = EXCLUDED.evidence,
      feedback = CASE
        WHEN metalab_mission_progress.status = 'completed' AND EXCLUDED.status <> 'completed'
          THEN metalab_mission_progress.feedback
        ELSE EXCLUDED.feedback
      END,
      attempt_count = metalab_mission_progress.attempt_count + 1,
      updated_at = NOW(),
      completed_at = CASE
        WHEN metalab_mission_progress.completed_at IS NOT NULL
          THEN metalab_mission_progress.completed_at
        WHEN EXCLUDED.status = 'completed' THEN NOW()
        ELSE NULL
      END
    RETURNING mission_id, status, answer, evidence, feedback, attempt_count,
              updated_at, completed_at
  `, [randomUUID(), input.studentId, input.missionId, input.status,
    JSON.stringify(input.answer), JSON.stringify(input.evidence), input.feedback]);
  return mapMission(result.rows[0]);
}

export async function databaseIsReady() {
  const result = await getPool().query<{ ready: boolean }>(`
    SELECT
      to_regclass('public.metalab_students') IS NOT NULL
      AND to_regclass('public.metalab_student_sessions') IS NOT NULL
      AND to_regclass('public.metalab_businesses') IS NOT NULL
      AND to_regclass('public.metalab_mission_progress') IS NOT NULL
      AND to_regclass('public.metalab_student_photos') IS NOT NULL
      AND to_regclass('public.metalab_student_deliveries') IS NOT NULL
      AND to_regclass('public.metalab_quick_missions') IS NOT NULL
      AND to_regclass('public.metalab_teacher_modules') IS NOT NULL
      AND to_regclass('public.metalab_teacher_missions') IS NOT NULL
      AND to_regclass('public.metalab_teacher_tasks') IS NOT NULL
      AND to_regclass('public.metalab_teacher_task_submissions') IS NOT NULL
      AND to_regclass('public.metalab_classes') IS NOT NULL
      AND to_regclass('public.metalab_instalab_posts') IS NOT NULL
      AND to_regclass('public.metalab_instalab_likes') IS NOT NULL
      AND to_regclass('public.metalab_instalab_comments') IS NOT NULL AS ready
  `);
  return result.rows[0]?.ready === true;
}
