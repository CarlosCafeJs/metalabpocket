'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useStudentState } from '@/hooks/useStudentState';

type DesktopConfigResponse = { backendOrigin?: string };

export default function CpfRegularizationForm() {
  const router = useRouter();
  const session = useStudentState();
  const [cpf, setCpf] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [desktopBackendOrigin, setDesktopBackendOrigin] = useState('');

  useEffect(() => {
    const isDesktop = window.metaLabDesktop?.enabled === true;
    setDesktop(isDesktop);
    if (!isDesktop) return;
    fetch('/api/desktop/config', { cache: 'no-store' })
      .then(response => response.json())
      .then((result: DesktopConfigResponse) => {
        if (result.backendOrigin) setDesktopBackendOrigin(result.backendOrigin);
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (desktop) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/student/cpf', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf })
      });
      const result = await response.json();
      if (!response.ok || result.regularized !== true) {
        throw new Error(result.error || 'Não foi possível regularizar seu CPF.');
      }
      setCpf('');
      window.dispatchEvent(new Event('metalab:session-changed'));
      await session.refresh();
      setMessage('CPF validado. Seu acesso normal foi restabelecido.');
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível regularizar seu CPF.');
    } finally {
      setBusy(false);
    }
  }

  let webRegularizationUrl = '';
  try {
    if (desktopBackendOrigin) webRegularizationUrl = new URL('/regularizar-cpf', desktopBackendOrigin).toString();
  } catch {
    webRegularizationUrl = '';
  }

  return (
    <main className="entry-page cpf-regularization-page">
      <section className="entry-story" aria-labelledby="cpf-regularization-title">
        <div className="entry-story-content">
          <span className="entry-overline">CAFÉFLOW LAB · REGULARIZAÇÃO</span>
          <h1 id="cpf-regularization-title">SEU CPF.<br /><em>SEU ACESSO.</em></h1>
          <p>O CPF é usado para proteger a identidade da sua conta. A conta e seus dados continuam guardados enquanto você regulariza o cadastro.</p>
          <div className="entry-stats" aria-label="Como funciona a regularização">
            <div><strong>24h</strong><span>prazo inicial</span></div>
            <div><strong>1º CPF</strong><span>regularização direta</span></div>
          </div>
        </div>
      </section>

      <section className="entry-form-column" aria-label="Regularizar CPF">
        <div className="student-form cpf-regularization-card">
          <span className="section-tag">ACESSO À FORMAÇÃO</span>
          <h2>Regularizar CPF.</h2>
          <p className="form-intro">Informe um CPF válido para manter o acesso às funcionalidades da sua conta.</p>

          {session.loading ? <p role="status">Verificando sua sessão…</p> : desktop ? (
            <div className="cpf-regularization-state" role="status">
              <p>Para validar o CPF com segurança, conclua a regularização no portal online do CaféFlow Lab.</p>
              {webRegularizationUrl
                ? <a className="button button-primary button-wide" href={webRegularizationUrl} target="_blank" rel="noreferrer">Abrir portal online ↗</a>
                : <p>Conecte o Desktop ao servidor oficial e entre novamente para receber o link de regularização.</p>}
            </div>
          ) : session.authenticated !== true ? (
            <div className="cpf-regularization-state" role="status">
              <p>Entre na sua conta para informar seu CPF. Se sua sessão expirou, o prazo de regularização continua disponível.</p>
              <Link className="button button-primary button-wide" href="/?modo=entrar">Ir para entrar</Link>
            </div>
          ) : session.student?.cpfStatus === 'complete' ? (
            <div className="cpf-regularization-state" role="status">
              <p>Seu CPF já está regularizado. Alterações em um CPF existente continuam sujeitas à aprovação docente.</p>
              <Link className="button button-primary button-wide" href="/dashboard">Voltar ao Painel</Link>
            </div>
          ) : session.student?.cpfStatus === 'pending' || session.student?.cpfStatus === 'expired' ? (
            <form className="cpf-regularization-form" onSubmit={submit}>
              <label htmlFor="regularization-cpf">CPF</label>
              <input
                id="regularization-cpf"
                name="cpf"
                inputMode="numeric"
                autoComplete="off"
                minLength={11}
                maxLength={14}
                placeholder="Digite seu CPF"
                value={cpf}
                onChange={event => setCpf(event.target.value)}
                required
                disabled={busy}
              />
              <p className="cpf-regularization-privacy">O CPF é validado e armazenado como resumo criptográfico. Ele não aparece em URLs ou na resposta desta operação.</p>
              <button className="button button-primary button-wide" type="submit" disabled={busy}>{busy ? 'Validando…' : 'Validar e manter meu acesso'}</button>
              <p className="form-message" role="status" aria-live="polite">{message}</p>
              <button className="text-button" type="button" onClick={async () => {
                await fetch('/api/session', { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined);
                window.dispatchEvent(new Event('metalab:session-changed'));
                router.replace('/');
              }}>Sair da conta</button>
            </form>
          ) : (
            <div className="cpf-regularization-state" role="status">
              <p>Não foi possível confirmar uma pendência de CPF nesta conta. Entre novamente ou peça ajuda ao professor.</p>
              <Link className="button button-secondary" href="/">Voltar à entrada</Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
