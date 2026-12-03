import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = async path => readFile(new URL(path, import.meta.url), 'utf8');

test('temporary credential is random, hashed at rest and issued only for owned student accounts', async () => {
  const service = await source('../src/server/student-passwords.ts');
  const migration = await source('../db/migrations/028_student_password_recovery.sql');
  assert.match(service, /randomBytes\(32\)\.toString\('base64url'\)/u);
  assert.match(service, /token_digest[\s\S]*?tokenDigest/u);
  assert.match(service, /classroom\.responsible_teacher_id=\$2/u);
  assert.match(service, /FOR SHARE OF assignment, classroom/u);
  assert.match(migration, /token_digest CHAR\(64\)/u);
  assert.doesNotMatch(migration, /credential\s+TEXT|password\s+TEXT/iu);
  assert.match(migration, /expires_at = issued_at \+ INTERVAL '5 minutes'/u);
  assert.match(service, /issuance\.issued_at \+ INTERVAL '5 minutes'/u);
  assert.match(service, /student_count\s*\|\| 0\) >= 5/u);
  assert.match(service, /revoked_at=clock_timestamp\(\)/u);
});

test('public reset is origin-checked, rate-limited and never creates a login session', async () => {
  const route = await source('../src/app/api/student/password-reset/route.ts');
  const service = await source('../src/server/student-passwords.ts');
  assert.match(route, /sameOrigin\(request\)/u);
  assert.match(route, /allowStudentPasswordResetAttempt/u);
  assert.match(service, /INTERVAL '15 minutes'/u);
  assert.match(service, /<= 30/u);
  assert.match(service, /FOR UPDATE OF reset, student/u);
  assert.match(service, /reset\.expires_at > clock_timestamp\(\)/u);
  assert.match(service, /UPDATE metalab_student_password_reset_credentials[\s\S]*?SET consumed_at=clock_timestamp\(\)/u);
  assert.match(service, /UPDATE metalab_student_sessions[\s\S]*?WHERE student_id=\$1 AND revoked_at IS NULL/u);
  assert.doesNotMatch(route, /setSessionCookie|createSessionMaterial/u);
});

test('authenticated password changes verify the current password and end existing sessions', async () => {
  const route = await source('../src/app/api/student/password/route.ts');
  const service = await source('../src/server/student-passwords.ts');
  const validation = await source('../src/server/validation.ts');
  assert.match(route, /readSessionToken\(request\)/u);
  assert.match(route, /sameOrigin\(request\)/u);
  assert.match(service, /verifyStudentPassword\(currentPassword, student\.password_hash\)/u);
  assert.match(service, /student\.cpf_pending_expires_at > clock_timestamp\(\)/u);
  assert.match(service, /event_type\)\s*\n\s*VALUES \(\$1, 'student', 'password_changed'\)/u);
  assert.match(validation, /password: z\.string\(\)\.min\(12\)\.max\(256\)/u);
  assert.match(validation, /value\.password === value\.passwordConfirm/u);
  assert.match(route, /clearSessionCookie\(response\)/u);
});

test('login explains that a temporary credential must be used through recovery', async () => {
  const login = await source('../src/app/api/session/route.ts');
  const entry = await source('../src/components/StudentEntry.tsx');
  const repository = await source('../src/server/repository.ts');
  assert.match(entry, /Recebeu um código do professor\? Defina sua senha aqui/u);
  assert.match(entry, /O código temporário não entra no campo Senha/u);
  assert.match(repository, /temporaryStudentCredentialStatus\(row\.id, password\)/u);
  assert.match(login, /STUDENT_TEMPORARY_CREDENTIAL_NOT_LOGIN/u);
  assert.match(login, /STUDENT_TEMPORARY_CREDENTIAL_EXPIRED/u);
});

test('teacher password reset allows five issuances per student and uses a custom modal', async () => {
  const service = await source('../src/server/student-passwords.ts');
  const panel = await source('../src/app/docente/painel/teacher-panel.tsx');
  const start = panel.indexOf('async function issueTemporaryStudentPassword()');
  const end = panel.indexOf('function openStudentPasswordResetDialog()', start);
  assert.match(service, /student_count\s*\|\| 0\) >= 5/u);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(panel.slice(start, end), /window\.confirm/u);
  assert.match(panel, /role="dialog"[\s\S]*?aria-modal="true"/u);
  assert.match(panel, /São permitidas até cinco emissões por aluno a cada hora/u);
});
