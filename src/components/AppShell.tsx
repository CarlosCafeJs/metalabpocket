'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useStudentState } from '@/hooks/useStudentState';
import DesktopSyncCoordinator from '@/components/DesktopSyncCoordinator';
import { StudentProfileMenu } from '@/components/StudentProfileMenu';
import { CpfPendingNotice } from '@/components/CpfPendingNotice';

type AppShellProps = {
  children: ReactNode;
  eyebrow?: string;
  title?: string;
  description?: string;
  actions?: ReactNode;
  socialMode?: boolean;
  gameFlowsMode?: boolean;
};

const navigation = [
  { href: '/dashboard', label: 'Painel', short: 'PA' },
  { href: '/sincronizacao', label: 'Sincronização', short: 'SI' },
  { href: '/turmas', label: 'Minha Turma', short: 'TU' },
  { href: '/missoes', label: 'Missões', short: 'MI' },
  { href: '/instalab', label: 'InstaFlow', short: 'IF' },
  { href: '/apresentacoes', label: 'Apresentações', short: 'AP' },
  { href: '/gameflows', label: 'GameFlows', short: 'GF' },
  { href: '/entregas', label: 'Entregas', short: 'EN' },
  { href: '/forum', label: 'Fórum', short: 'FO' }
];

function cpfRegularizationHref(origin: string | null) {
  if (!origin) return '/regularizar-cpf';
  try { return new URL('/regularizar-cpf', origin).toString(); }
  catch { return '/regularizar-cpf'; }
}

export function AppShell({ children, eyebrow, title, description, actions, socialMode = false, gameFlowsMode = false }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useStudentState();
  const [hydrated, setHydrated] = useState(false);
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    setHydrated(true);
    setDesktop(window.metaLabDesktop?.enabled === true);
    if (pathname === '/sincronizacao' && window.metaLabDesktop?.enabled !== true) router.replace('/dashboard');
    if (!session.loading && session.authenticated === false) router.replace('/');
    if (!session.loading && session.authenticated && session.student?.cpfStatus === 'expired' && !window.metaLabDesktop?.enabled && pathname !== '/regularizar-cpf') {
      router.replace('/regularizar-cpf');
    }
    if (!session.loading && session.authenticated && window.metaLabDesktop?.enabled && pathname !== '/missoes' && pathname !== '/sincronizacao') router.replace('/missoes');
    if (!session.loading && session.authenticated && session.enrolled === false && pathname !== '/turmas') router.replace('/turmas');
  }, [router, pathname, session.authenticated, session.enrolled, session.loading, session.student?.cpfStatus]);

  useEffect(() => {
    const student = session.student;
    if (session.loading || session.authenticated !== true || student?.cpfStatus !== 'pending'
      || student.cpfSecondsRemaining === null || student.cpfSecondsRemaining === undefined) return;
    let timer = 0;
    let cancelled = false;
    const schedule = (delayMs: number) => {
      timer = window.setTimeout(() => void checkStatus(), delayMs);
    };
    const checkStatus = async () => {
      try {
        const desktopSession = window.metaLabDesktop?.enabled === true;
        const response = await fetch(desktopSession ? '/api/desktop/session' : '/api/session', { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) {
          if (desktopSession) {
            router.replace('/regularizar-cpf');
            return;
          }
          if (!cancelled) schedule(5000);
          return;
        }
        const payload = await response.json() as { active?: boolean; student?: { cpfStatus?: string; cpfSecondsRemaining?: number | null } };
        if (!payload.active) {
          router.replace('/');
          return;
        }
        if (payload.student?.cpfStatus === 'expired') {
          router.replace('/regularizar-cpf');
          return;
        }
        if (payload.student?.cpfStatus === 'pending' && typeof payload.student.cpfSecondsRemaining === 'number') {
          schedule(Math.max(1000, (payload.student.cpfSecondsRemaining + 1) * 1000));
          return;
        }
        void session.refresh();
      } catch {
        if (!cancelled) schedule(5000);
      }
    };
    schedule(Math.max(1000, (student.cpfSecondsRemaining + 1) * 1000));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [router, session.authenticated, session.loading, session.refresh, session.student?.cpfStatus, session.student?.cpfSecondsRemaining]);

  async function leave() {
    await fetch(desktop ? '/api/desktop/session' : '/api/session', { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined);
    sessionStorage.removeItem('metalab-pocket-entry');
    window.dispatchEvent(new Event('metalab:session-changed'));
    router.replace('/');
    router.refresh();
  }

  const needsClass = !desktop && session.authenticated === true && session.enrolled === false;
  const blockedByClass = needsClass && pathname !== '/turmas';
  const visibleNavigation = navigation.filter(item => item.href === '/sincronizacao' ? desktop : !desktop || item.href === '/missoes');

  return (
    <div className={`app-shell${socialMode ? ' social-shell' : ''}${gameFlowsMode ? ' gameflows-auth-shell gf3-auth-shell' : ''}`}>
      <DesktopSyncCoordinator />
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      {!needsClass && !socialMode && !gameFlowsMode && <aside className="app-sidebar" aria-label="Navegação principal">
        <Link className="shell-brand" href={desktop ? '/missoes' : '/dashboard'} aria-label="CaféFlow Lab — Painel">
          <Image src="/branding/cafeflow-logo.png" alt="CaféFlow Software Lab" width={190} height={107} priority />
          <span>LAB</span>
        </Link>
        <nav className="shell-nav">
          {navigation.filter(item => item.href === '/sincronizacao' ? desktop : !desktop || item.href === '/missoes').map(item => {
            const active = hydrated && (pathname === item.href || (item.href === '/missoes' && pathname.startsWith('/missoes/')));
            return (
              <Link key={item.href} href={item.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
                <i aria-hidden="true">{item.short}</i><span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="shell-safety">
          <span aria-hidden="true">✦</span>
          <div><strong>Ambiente de aprendizagem</strong><small>Atividades organizadas por turma</small></div>
        </div>
      </aside>}

      <div className={`shell-content${needsClass ? ' class-required-shell' : ''}${gameFlowsMode ? ' gf3-auth-content' : ''}`}>
        <header className={`shell-topbar${gameFlowsMode ? ' gf3-student-header' : ''}`}>
          {gameFlowsMode ? <>
            <div className="gf3-header-brand">
              <Link className="gf3-return-link" href="/dashboard"><span aria-hidden="true">←</span> CaféFlow Lab</Link>
              <Link className="gf3-wordmark" href="/gameflows" aria-label="GameFlows — Arquivo de casos">
                <span>DCE <i aria-hidden="true">/</i> GAMEFLOWS</span><strong>Divisão de Casos Especiais</strong>
              </Link>
            </div>
            <nav className="gf3-header-nav" aria-label="Navegação do GameFlows">
              <Link href="/gameflows" aria-current={pathname.startsWith('/gameflows') ? 'page' : undefined}>Arquivo de casos</Link>
            </nav>
            <StudentProfileMenu student={session.student} />
            <button className="gf3-logout-button" type="button" onClick={leave}>Sair</button>
          </> : <>
            {needsClass
              ? <Link className="mobile-brand" href="/turmas"><strong>CaféFlow Lab</strong><span>Entre em uma turma para continuar</span></Link>
              : socialMode
                ? <div className="mobile-brand"><strong>CaféFlow Lab</strong><span>Ambiente de aprendizagem</span></div>
                : <Link className="shell-topbar-brand" href={desktop ? '/missoes' : '/dashboard'} aria-label="CaféFlow Lab — Painel">
                    <span className="shell-topbar-logo"><Image src="/branding/cafeflow-logo.png" alt="" width={190} height={107} priority /></span>
                    <span className="shell-topbar-wordmark"><strong>CaféFlow Lab</strong><small>NEOPOP ARCADE</small></span>
                  </Link>}
            {!needsClass && !socialMode && <nav className="shell-desktop-nav" aria-label="Navegação principal">
              {visibleNavigation.map(item => {
                const active = hydrated && (pathname === item.href || (item.href === '/missoes' && pathname.startsWith('/missoes/')));
                return <Link key={item.href} href={item.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>{item.label}</Link>;
              })}
            </nav>}
            <StudentProfileMenu student={session.student} />
            <button className="text-button" type="button" onClick={leave}>Encerrar</button>
          </>}
        </header>

        {!needsClass && !socialMode && !gameFlowsMode && <nav className="mobile-nav" aria-label="Navegação móvel">
          {visibleNavigation.map(item => {
            const active = hydrated && (pathname === item.href || (item.href === '/missoes' && pathname.startsWith('/missoes/')));
            return <Link key={item.href} href={item.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>{item.label}</Link>;
          })}
        </nav>}

        <main id="main-content" className={`shell-main${gameFlowsMode ? ' gf3-shell-main' : ''}`}>
          {blockedByClass ? <section className="student-class-required" role="status"><span className="section-tag">ACESSO À FORMAÇÃO</span><h1>Entre em uma turma para continuar</h1><p>Peça o código ao professor e informe-o na página Turmas. Depois disso, as atividades e os dados da formação serão liberados para sua conta.</p><Link className="button button-primary" href="/turmas">Ir para Turmas <span aria-hidden="true">→</span></Link></section> : (eyebrow || title || description || actions) && (
            <header className="page-heading">
              <div>
                {eyebrow && <span className="section-tag">{eyebrow}</span>}
                {title && <h1>{title}</h1>}
                {description && <p>{description}</p>}
              </div>
              {actions && <div className="page-actions">{actions}</div>}
            </header>
          )}
          {!blockedByClass && <CpfPendingNotice
            status={session.student?.cpfStatus}
            expiresAt={session.student?.cpfExpiresAt}
            secondsRemaining={session.student?.cpfSecondsRemaining}
            href={desktop ? cpfRegularizationHref(session.desktopBackendOrigin) : '/regularizar-cpf'}
          />}
          {!blockedByClass && session.error && <div className="inline-notice" role="status">Sua sessão será sincronizada quando a conexão voltar. Você ainda pode consultar o conteúdo local.</div>}
          {!blockedByClass && children}
        </main>
      </div>
    </div>
  );
}
