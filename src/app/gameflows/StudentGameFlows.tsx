'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

type Option = {
  caseId: string;
  title: string;
  description: string;
  openingStory: string;
  objective: string;
  classId: string;
  className: string;
  weeklyContent: string;
  sessionId: string | null;
  sessionState: string | null;
  directorMessage: string | null;
  gateCount: number;
  participantCount: number;
  isParticipant: boolean;
};
type HistoryRow = {
  sessionId: string;
  caseId: string;
  state: string;
  caseTitle: string;
  classId: string;
  className: string;
  startedAt: string | null;
  endedAt: string | null;
  totalXp: number;
  completedGates: number;
  gateCount: number;
};
type RankRow = { studentId: string; fullName: string; totalXp: number; completedGates: number; operations: number };
type Panel = 'cases' | 'history' | 'ranking';
type CaseFilter = 'all' | 'waiting' | 'active';

const labels: Record<string, string> = {
  waiting: 'Aguardando a equipe',
  running: 'Em andamento',
  paused: 'Pausada pelo professor',
  completed: 'Concluída',
  ended: 'Encerrada',
  cancelled: 'Cancelada',
};
const dateLabel = (value: string | null) => value
  ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : '—';

export default function StudentGameFlows() {
  const [options, setOptions] = useState<Option[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [rankings, setRankings] = useState<Record<string, RankRow[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [panel, setPanel] = useState<Panel>('cases');
  const [caseFilter, setCaseFilter] = useState<CaseFilter>('all');

  const load = useCallback(async () => {
    const response = await fetch('/api/student/gameflows', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar os casos.');
    const rows = data.cases || [];
    setOptions(rows);
    return rows as Option[];
  }, []);

  useEffect(() => {
    let active = true;
    void load().then(async (rows) => {
      const historyResponse = await fetch('/api/student/gameflows/history', { cache: 'no-store', credentials: 'same-origin' });
      if (historyResponse.ok) {
        const data = await historyResponse.json();
        if (active) setHistory(data.sessions || []);
      }
      const classIds = [...new Set(rows.map((row) => row.classId))];
      const next: Record<string, RankRow[]> = {};
      for (const classId of classIds) {
        const response = await fetch(`/api/student/gameflows/ranking?classId=${encodeURIComponent(classId)}`, { cache: 'no-store', credentials: 'same-origin' });
        if (response.ok) {
          const data = await response.json();
          next[classId] = data.ranking || [];
        }
      }
      if (active) setRankings(next);
    }).catch((error) => {
      if (active) setMessage(error.message || 'Falha ao carregar os arquivos.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load]);

  async function enter(option: Option) {
    if (!option.sessionId) return;
    setBusy(option.sessionId);
    setMessage('');
    try {
      const response = await fetch(`/api/student/gameflows/sessions/${option.sessionId}/join`, { method: 'POST', credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível entrar na sala.');
      window.location.assign(`/gameflows/sessoes/${option.sessionId}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível entrar.');
      await load().catch(() => undefined);
    } finally {
      setBusy('');
    }
  }

  const available = useMemo(
    () => options.filter((item) => !item.sessionState || ['waiting', 'running', 'paused'].includes(item.sessionState)),
    [options],
  );
  const visibleCases = useMemo(() => available.filter((item) => {
    if (caseFilter === 'waiting') return !item.sessionState || item.sessionState === 'waiting';
    if (caseFilter === 'active') return ['running', 'paused'].includes(item.sessionState || '');
    return true;
  }), [available, caseFilter]);
  const publishedRankings = Object.entries(rankings).filter(([, rows]) => rows.length);
  const tabs: Array<{ id: Panel; label: string; count: number; marker: string }> = [
    { id: 'cases', label: 'Casos ativos', count: available.length, marker: '01' },
    { id: 'history', label: 'Arquivo concluído', count: history.length, marker: '02' },
    { id: 'ranking', label: 'Investigadores', count: publishedRankings.length, marker: '03' },
  ];

  if (loading) return <div className="gameflows-page gf3-page gf3-student-page" aria-busy="true"><div className="gameflows-wrap gf3-page-shell"><div className="gf3-loading-mark" aria-hidden="true">DCE</div><p role="status">Abrindo os arquivos da turma…</p></div></div>;

  return <div className="gameflows-page gf3-page gf3-student-page">
    <div className="gameflows-wrap gf3-page-shell">
      <header className="gf3-entry-hero">
        <div className="gf3-entry-copy">
          <span className="gf3-eyebrow"><i aria-hidden="true"/> DIVISÃO DE CASOS ESPECIAIS · ARQUIVO 01</span>
          <h1>CASOS NÃO SE RESOLVEM SOZINHOS<span>.</span></h1>
          <p>Examine as evidências. Descubra o que não se encaixa. Resolva o mistério com sua turma.</p>
          <a className="gf3-text-link" href="#gf3-case-library">Ir ao arquivo <span aria-hidden="true">↓</span></a>
        </div>
        <div className="gf3-hero-art" aria-hidden="true">
          <span className="gf3-hero-stamp">DCE<br/>1986</span>
          <span className="gf3-hero-ticket">CASO<br/><b>{String(available.length).padStart(2, '0')}</b><br/>ABERTO</span>
          <i className="gf3-hero-spark">✳</i>
        </div>
      </header>

      {message && <p className="gameflows-notice error gf3-notice" role="alert">{message}</p>}

      <nav className="gf3-archive-nav" aria-label="Seções da divisão">
        {tabs.map((tab) => <button type="button" key={tab.id} aria-pressed={panel === tab.id} className={panel === tab.id ? 'is-active' : ''} onClick={() => setPanel(tab.id)}>
          <span className="gf3-tab-index">{tab.marker}</span><span>{tab.label}</span><small>{String(tab.count).padStart(2, '0')}</small>
        </button>)}
      </nav>

      {panel === 'cases' && <section className="gf3-library" id="gf3-case-library" aria-labelledby="gf3-case-heading">
        <header className="gf3-library-heading">
          <div><span className="gf3-eyebrow">ARQUIVO DE CASOS</span><h2 id="gf3-case-heading">Investigações da sua turma</h2><p>As operações abertas ficam aqui até o professor iniciar ou retomar a sessão.</p></div>
          <button type="button" className="button button-secondary gf3-refresh-button" onClick={() => void load()}>↻ Atualizar arquivos</button>
        </header>
        <div className="gf3-filter-row" role="group" aria-label="Filtrar casos">
          {([
            { id: 'all', label: 'Todos', count: available.length },
            { id: 'waiting', label: 'Aguardando equipe', count: available.filter((item) => !item.sessionState || item.sessionState === 'waiting').length },
            { id: 'active', label: 'Em andamento', count: available.filter((item) => ['running', 'paused'].includes(item.sessionState || '')).length },
          ] as const).map((filter) => <button type="button" key={filter.id} aria-pressed={caseFilter === filter.id} onClick={() => setCaseFilter(filter.id)}>{filter.label}<small>{filter.count}</small></button>)}
        </div>

        {visibleCases.length ? <div className="gf3-case-library-list">
          {visibleCases.map((item, index) => {
            const canEnter = Boolean(item.sessionId && (item.sessionState === 'waiting' || item.isParticipant));
            const canResume = item.isParticipant && item.sessionState !== 'waiting';
            return <article className={`gameflows-case-file-row gf3-case-record${index === 0 ? ' is-lead' : ''}`} key={`${item.caseId}:${item.classId}`}>
              <div className="gf3-case-index" aria-label={`Caso ${String(index + 1).padStart(3, '0')}`}><span>DCE</span><strong>{String(index + 1).padStart(3, '0')}</strong></div>
              <div className="gameflows-case-file-copy gf3-case-copy">
                <div className="gameflows-case-file-line"><span className={`gameflows-status ${item.sessionState || 'draft'}`}>{labels[item.sessionState || ''] || 'Caso publicado'}</span><small>{item.className}</small></div>
                <h3>{item.title}</h3>
                <p>{item.description || item.openingStory || 'Arquivo educacional confidencial.'}</p>
                <div className="gameflows-case-meta"><span>{item.participantCount} preparado(s)</span>{item.sessionId && item.directorMessage && <span>{item.directorMessage}</span>}</div>
              </div>
              <details className="gf3-dossier-disclosure">
                <summary className="button button-secondary"><span aria-hidden="true">▣</span> Abrir dossiê</summary>
                <div className="gf3-case-dossier-content">
                  <div><span className="gf3-dossier-label">CONTEXTO DO CASO</span><p>{item.openingStory || item.description || 'O professor compartilhará os detalhes ao abrir a investigação.'}</p></div>
                  {item.objective && <div><span className="gf3-dossier-label">OBJETIVO</span><p>{item.objective}</p></div>}
                  {item.weeklyContent && <div><span className="gf3-dossier-label">CONTEÚDO DA TURMA</span><p>{item.weeklyContent}</p></div>}
                  <div className="gf3-dossier-facts"><span>{item.className}</span><span>{item.gateCount} gates</span><span>{item.participantCount} investigador(es) na sala</span><span>{item.sessionState ? labels[item.sessionState] || item.sessionState : 'Sala ainda não aberta'}</span></div>
                  {canEnter ? <button className="button button-primary" type="button" disabled={busy === item.sessionId} onClick={() => void enter(item)}>{busy === item.sessionId ? 'Conectando…' : canResume ? 'Retomar investigação' : 'Entrar na sala de espera'}</button> : <p className="gf3-entry-locked" role="status">{item.sessionId ? 'A entrada foi encerrada quando a investigação começou.' : 'A sala estará disponível quando o professor abrir a investigação.'}</p>}
                </div>
              </details>
            </article>;
          })}
        </div> : <div className="gameflows-empty gf3-empty"><span className="gf3-empty-glyph" aria-hidden="true">∅</span><h3>{available.length ? 'Nenhum caso neste filtro' : 'Nenhum caso disponível'}</h3><p>{available.length ? 'Escolha outro filtro para consultar as investigações.' : 'Quando seu professor publicar uma investigação para esta turma, ela aparecerá neste arquivo.'}</p>{!available.length && <Link href="/turmas" className="button button-secondary">Ver minha turma</Link>}</div>}
      </section>}

      {panel === 'history' && <section className="gf3-library" aria-labelledby="gf3-history-heading">
        <header className="gf3-library-heading"><div><span className="gf3-eyebrow">ARQUIVO CONCLUÍDO</span><h2 id="gf3-history-heading">Investigações anteriores</h2><p>Seu progresso e somente os resultados publicados pela equipe docente.</p></div></header>
        {history.length ? <div className="gf3-history-list">{history.map((row, index) => <article className="gf3-history-record" key={row.sessionId}>
          <span className="gf3-history-number">{String(index + 1).padStart(2, '0')}</span><div><span className="gf3-dossier-label">{row.className} · {dateLabel(row.endedAt)}</span><h3>{row.caseTitle}</h3><p>{row.completedGates}/{row.gateCount} gates concluídos · {row.totalXp} XP publicados</p></div>
          <Link className="button button-secondary" href={`/gameflows/sessoes/${row.sessionId}`}>Abrir dossiê <span aria-hidden="true">→</span></Link>
        </article>)}</div> : <div className="gameflows-empty gf3-empty"><span className="gf3-empty-glyph" aria-hidden="true">▤</span><h3>O arquivo ainda está vazio</h3><p>As operações aparecerão aqui depois que terminarem.</p></div>}
      </section>}

      {panel === 'ranking' && <section className="gf3-library" aria-labelledby="gf3-ranking-heading">
        <header className="gf3-library-heading"><div><span className="gf3-eyebrow">RESULTADOS PUBLICADOS</span><h2 id="gf3-ranking-heading">Quadro de investigadores</h2><p>O quadro mostra apenas resultados aprovados e publicados pelo professor.</p></div></header>
        {publishedRankings.length ? publishedRankings.map(([classId, rows]) => <section className="gf3-ranking-board" key={classId}>
          <h3>{options.find((item) => item.classId === classId)?.className || 'Turma'}</h3><div className="gameflows-ranking">{rows.map((row, index) => <article className="gameflows-ranking-row gf3-ranking-row" key={row.studentId}><span className="gf3-rank-position">{String(index + 1).padStart(2, '0')}</span><strong>{row.fullName}</strong><span>{row.totalXp} XP · {row.completedGates} gates · {row.operations} operações</span></article>)}</div>
        </section>) : <div className="gameflows-empty gf3-empty"><span className="gf3-empty-glyph" aria-hidden="true">✳</span><h3>O quadro ainda não tem resultados</h3><p>As pontuações entram no ranking somente depois da revisão e publicação pelo professor.</p></div>}
      </section>}
    </div>
  </div>;
}
