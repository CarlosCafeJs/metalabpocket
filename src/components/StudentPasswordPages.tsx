'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useStudentState } from '@/hooks/useStudentState';

type ApiResult = { error?: string; reset?: boolean; changed?: boolean };

async function submitPasswordForm(path: string, body: Record<string, string>) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({})) as ApiResult;
  if (!response.ok) throw new Error(result.error || 'Não foi possível salvar a nova senha.');
}

export function StudentPasswordResetPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [complete, setComplete] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const credential = String(data.get('credential') || '').trim();
    const password = String(data.get('password') || '');
    const passwordConfirm = String(data.get('passwordConfirm') || '');
    if (password !== passwordConfirm) {
      setMessage('As senhas não conferem.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await submitPasswordForm('/api/student/password-reset', { credential, password, passwordConfirm });
      form.reset();
      setComplete(true);
      setMessage('Senha definida. A credencial temporária foi consumida e as sessões anteriores foram encerradas.');
      window.setTimeout(() => router.replace('/entrar'), 1800);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível redefinir sua senha.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="student-form password-management-form" onSubmit={submit} noValidate>
    <span className="section-tag">RECUPERAÇÃO DE ACESSO</span>
    <h2>Defina uma nova senha.</h2>
    <p className="form-intro">Use a credencial temporária recebida do professor. Ela só permite criar uma nova senha e expira em cinco minutos.</p>
    <label htmlFor="reset-credential">Credencial temporária</label>
    <input id="reset-credential" name="credential" autoComplete="one-time-code" maxLength={43} required disabled={complete} />
    <label htmlFor="reset-password">Nova senha</label>
    <input id="reset-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete} />
    <label htmlFor="reset-password-confirm">Confirme a nova senha</label>
    <input id="reset-password-confirm" name="passwordConfirm" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete} />
    <button className="button button-primary button-wide" type="submit" disabled={busy || complete}>{busy ? 'Salvando…' : 'Definir nova senha'}</button>
    <p className={`form-message${complete ? ' password-success' : ''}`} role="status" aria-live="polite">{message}</p>
    <p className="privacy-copy">A senha temporária não é uma senha de login. Depois da troca, entre com a nova senha. Se o código expirou ou já foi usado, peça outra credencial ao professor.</p>
    <p className="privacy-copy"><Link className="entry-mode-toggle" href="/entrar">Voltar para entrar</Link></p>
  </form>;
}

function TemporaryCredentialForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [complete, setComplete] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const credential = String(data.get('credential') || '').trim();
    const password = String(data.get('password') || '');
    const passwordConfirm = String(data.get('passwordConfirm') || '');
    if (password !== passwordConfirm) {
      setMessage('As senhas não conferem.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await submitPasswordForm('/api/student/password-reset', { credential, password, passwordConfirm });
      form.reset();
      setComplete(true);
      setMessage('Senha definida. Entre novamente com a nova senha.');
      window.setTimeout(() => router.replace('/entrar'), 1800);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível redefinir sua senha.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="password-option-form" onSubmit={submit} noValidate>
    <h3>Recuperar com credencial temporária</h3>
    <p>Digite o código de cinco minutos fornecido pelo professor. Ele não abre sua conta antes da troca.</p>
    <label htmlFor="security-reset-credential">Credencial temporária</label>
    <input id="security-reset-credential" name="credential" autoComplete="one-time-code" maxLength={43} required disabled={complete} />
    <label htmlFor="security-reset-password">Nova senha</label>
    <input id="security-reset-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete} />
    <label htmlFor="security-reset-password-confirm">Confirme a nova senha</label>
    <input id="security-reset-password-confirm" name="passwordConfirm" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete} />
    <button className="button button-secondary" type="submit" disabled={busy || complete}>{busy ? 'Salvando…' : 'Definir nova senha'}</button>
    <p className={`form-message${complete ? ' password-success' : ''}`} role="status" aria-live="polite">{message}</p>
    {complete && <Link className="entry-mode-toggle" href="/entrar">Ir para entrar</Link>}
  </form>;
}

export function StudentPasswordSecurityPage() {
  const router = useRouter();
  const session = useStudentState();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [complete, setComplete] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') || '');
    const password = String(data.get('password') || '');
    const passwordConfirm = String(data.get('passwordConfirm') || '');
    if (password !== passwordConfirm) {
      setMessage('As senhas novas não conferem.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await submitPasswordForm('/api/student/password', { currentPassword, password, passwordConfirm });
      form.reset();
      setComplete(true);
      setMessage('Senha alterada. Sua sessão foi encerrada por segurança. Entre novamente.');
      window.setTimeout(() => router.replace('/entrar'), 1800);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível alterar sua senha.');
    } finally {
      setBusy(false);
    }
  }

  if (session.loading) return <div className="entry-returning"><p>Verificando sua sessão…</p></div>;

  if (!session.authenticated || !session.student) return <section className="student-form password-management-form">
    <span className="section-tag">SEGURANÇA DA CONTA</span>
    <h2>Entre para gerenciar sua senha.</h2>
    <p className="form-intro">Se você esqueceu a senha, pode redefini-la com a credencial temporária do professor.</p>
    <Link className="button button-primary button-wide password-action-link" href="/entrar">Entrar</Link>
    <Link className="student-regularization-link" href="/recuperar-senha">Recuperar com credencial temporária</Link>
  </section>;

  return <section className="student-form password-management-form">
    <span className="section-tag">SEGURANÇA DA CONTA</span>
    <h2>Segurança e senha.</h2>
    <p className="form-intro">Olá, {session.student.displayName}. Sua senha nunca é exibida ao professor.</p>
    {session.student.cpfStatus === 'expired' && <p className="student-cpf-pending-copy">Regularize seu CPF antes de alterar a senha desta sessão.</p>}
    <form className="password-option-form" onSubmit={changePassword} noValidate>
      <h3>Alterar minha senha</h3>
      <label htmlFor="current-student-password">Senha atual</label>
      <input id="current-student-password" name="currentPassword" type="password" autoComplete="current-password" maxLength={256} required disabled={complete || session.student.cpfStatus === 'expired'} />
      <label htmlFor="new-student-password">Nova senha</label>
      <input id="new-student-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete || session.student.cpfStatus === 'expired'} />
      <label htmlFor="confirm-student-password">Confirme a nova senha</label>
      <input id="confirm-student-password" name="passwordConfirm" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={complete || session.student.cpfStatus === 'expired'} />
      <button className="button button-primary" type="submit" disabled={busy || complete || session.student.cpfStatus === 'expired'}>{busy ? 'Salvando…' : 'Alterar senha'}</button>
      <p className={`form-message${complete ? ' password-success' : ''}`} role="status" aria-live="polite">{message}</p>
      {complete && <Link className="entry-mode-toggle" href="/entrar">Ir para entrar</Link>}
    </form>
    {session.student.cpfStatus !== 'expired' && <TemporaryCredentialForm />}
    {session.student.cpfStatus === 'expired' && <Link className="student-regularization-link" href="/regularizar-cpf">Regularizar CPF</Link>}
    <p className="privacy-copy"><Link className="entry-mode-toggle" href="/dashboard">Voltar ao Painel</Link></p>
  </section>;
}
