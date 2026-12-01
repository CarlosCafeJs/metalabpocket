'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getInstaFlowConversionAmount } from '@/domain/cafecoins-policy.mjs';

type Evaluation = {
  id: string;
  score: number;
  maximumScore: number;
  comment: string;
  className: string | null;
  activityTitle: string | null;
  publishedAt: string | null;
};
type Entry = { id: string; amount: number; entryType: string; description: string; createdAt: string };
type PanelData = {
  evaluations: Evaluation[];
  wallets: {
    gameflows: { balance: number; entries: Entry[] };
    instaflow: { balance: number; entries: Entry[] };
  };
};

const date = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value));

export default function StudentPanelOverview() {
  const [data, setData] = useState<PanelData | null>(null);
  const [amount, setAmount] = useState('1000');
  const [message, setMessage] = useState('Carregando notas e carteiras…');
  const [busy, setBusy] = useState(false);
  const operation = useRef<{ amount: number; id: string } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch('/api/student/panel', { cache: 'no-store', credentials: 'same-origin' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível carregar as notas e carteiras.');
    setData(result);
    setMessage('');
  }, []);

  useEffect(() => { void load().catch(error => setMessage(error.message)); }, [load]);

  const average = useMemo(() => {
    if (!data?.evaluations.length) return null;
    return data.evaluations.reduce((sum, evaluation) => sum + evaluation.score / evaluation.maximumScore * 10, 0) / data.evaluations.length;
  }, [data]);

  async function convert(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < 1000 || value % 1000 !== 0 || !data) return;
    const received = value / 100;
    if (!window.confirm(`Converter ${value.toLocaleString('pt-BR')} CaféCoins do GameFlows em ${received.toLocaleString('pt-BR')} CaféCoins do InstaFlow?`)) return;
    const current = operation.current?.amount === value ? operation.current : { amount: value, id: crypto.randomUUID() };
    operation.current = current;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/student/gameflows/cafecoins/convert', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: value, requestId: current.id })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível converter as CaféCoins.');
      operation.current = null;
      await load();
      setMessage(`${result.amount.toLocaleString('pt-BR')} GameFlows CaféCoins convertidas. Você recebeu ${result.received.toLocaleString('pt-BR')} CaféCoins no InstaFlow.`);
    } catch (error) {
      setMessage(error instanceof Error ? `${error.message} Se houve falha de conexão, tente novamente sem mudar o valor.` : 'Não foi possível converter as CaféCoins. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="student-panel-overview" aria-label="Notas e carteiras">
    <div className="student-panel-metrics">
      <article><small>Avaliações publicadas</small><strong>{data?.evaluations.length ?? '—'}</strong><span>{average === null ? 'Nenhuma nota publicada' : `Média proporcional: ${average.toFixed(1).replace('.', ',')} / 10`}</span></article>
      <article className="student-panel-gameflows-wallet"><small>Carteira GameFlows</small><strong>{data?.wallets.gameflows.balance.toLocaleString('pt-BR') ?? '—'}</strong><span>CaféCoins · XP e notas ficam separados</span></article>
      <article className="student-panel-instaflow-wallet"><small>Carteira InstaFlow</small><strong>{data?.wallets.instaflow.balance.toLocaleString('pt-BR') ?? '—'}</strong><span>CaféCoins disponíveis para o InstaFlow</span></article>
    </div>

    {data && <div className="student-panel-columns">
      <section className="student-panel-card">
        <header><div><span className="section-tag">CONVERSÃO ENTRE CARTEIRAS</span><h2>GameFlows → InstaFlow</h2></div></header>
        <p>A cada 1.000 CaféCoins do GameFlows, você recebe 10 CaféCoins no InstaFlow. A conversão é feita em valores múltiplos de 1.000.</p>
        <form className="student-coin-conversion" onSubmit={convert}>
          <label>GameFlows CaféCoins<input type="number" min={1000} step={1000} max={2147483000} value={amount} onChange={event => setAmount(event.target.value)} disabled={busy}/></label>
          <span aria-hidden="true">→</span>
          <strong>{(getInstaFlowConversionAmount(Number(amount)) ?? 0).toLocaleString('pt-BR')} InstaFlow CaféCoins</strong>
          <button className="button button-primary" disabled={busy || !data || getInstaFlowConversionAmount(Number(amount)) === null}>{busy ? 'Convertendo…' : operation.current ? 'Tentar conversão novamente' : 'Converter'}</button>
        </form>
        <p className="student-panel-message" role="status">{message}</p>
        <details><summary>Extrato GameFlows CaféCoins</summary><WalletEntries entries={data.wallets.gameflows.entries}/></details>
        <details><summary>Extrato InstaFlow CaféCoins</summary><WalletEntries entries={data.wallets.instaflow.entries}/></details>
      </section>

      <section className="student-panel-card student-panel-grades">
        <header><div><span className="section-tag">ACOMPANHAMENTO ACADÊMICO</span><h2>Notas publicadas</h2></div></header>
        {data.evaluations.length ? <div className="student-panel-grade-list">{data.evaluations.slice(0, 12).map(evaluation => <article key={evaluation.id}>
          <div><strong>{evaluation.activityTitle || 'Avaliação'}</strong><small>{evaluation.className || 'Turma'}{evaluation.publishedAt ? ` · ${date(evaluation.publishedAt)}` : ''}</small>{evaluation.comment && <p>{evaluation.comment}</p>}</div>
          <span>{evaluation.score.toLocaleString('pt-BR')}<small> / {evaluation.maximumScore.toLocaleString('pt-BR')}</small></span>
        </article>)}</div> : <p>Suas avaliações aparecerão aqui quando o professor publicar uma nota.</p>}
      </section>
    </div>}
  </section>;
}

function WalletEntries({ entries }: { entries: Entry[] }) {
  return entries.length ? <ul className="student-panel-wallet-history">{entries.slice(0, 12).map(entry => <li key={entry.id}>
    <span>{entry.description}<small>{date(entry.createdAt)}</small></span>
    <strong className={entry.amount < 0 ? 'is-debit' : 'is-credit'}>{entry.amount > 0 ? '+' : ''}{entry.amount.toLocaleString('pt-BR')}</strong>
  </li>)}</ul> : <p>Nenhuma movimentação registrada.</p>;
}
