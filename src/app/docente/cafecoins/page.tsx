'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

type PublishedResult = {
  sessionId: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  caseTitle: string;
  approvedXp: number;
  completedGates: number;
  rankPosition: number;
  publishedAt: string;
};
type Operation = { key: string; amount: number; description: string; id: string };
const resultKey = (result: PublishedResult) => `${result.sessionId}:${result.studentId}`;
const date = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'America/Sao_Paulo' }).format(new Date(value));

export default function TeacherCafeCoinsPage() {
  const [results, setResults] = useState<PublishedResult[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [amount, setAmount] = useState('100');
  const [description, setDescription] = useState('Recompensa da investigação');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Carregando resultados publicados…');
  const operation = useRef<Operation | null>(null);
  const selected = useMemo(() => results.find(result => resultKey(result) === selectedKey), [results, selectedKey]);

  const load = useCallback(async () => {
    const response = await fetch('/api/teacher/gameflows-cafecoins', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar os resultados publicados.');
    const available = Array.isArray(data.results) ? data.results as PublishedResult[] : [];
    setResults(available);
    setSelectedKey(current => available.some(result => resultKey(result) === current) ? current : available[0] ? resultKey(available[0]) : '');
    setMessage('');
  }, []);

  useEffect(() => { void load().catch(error => setMessage(error instanceof Error ? error.message : 'Não foi possível carregar os resultados.')); }, [load]);

  async function award(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setMessage('');
    try {
      const key = resultKey(selected);
      const sameOperation = operation.current?.key === key
        && operation.current.amount === Number(amount)
        && operation.current.description === description;
      const current = sameOperation ? operation.current! : { key, amount: Number(amount), description, id: crypto.randomUUID() };
      operation.current = current;
      const response = await fetch('/api/teacher/gameflows-cafecoins', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: selected.sessionId, studentId: selected.studentId, amount: Number(amount), description, requestId: current.id })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível conceder CaféCoins.');
      operation.current = null;
      await load();
      setMessage(`${Number(amount).toLocaleString('pt-BR')} CaféCoins concedidas a ${selected.studentName} pelo resultado publicado.`);
    } catch (error) {
      setMessage(error instanceof Error ? `${error.message} Em caso de falha de conexão, tente novamente sem mudar os dados.` : 'Não foi possível conceder CaféCoins.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="teacher-page teacher-cafecoins-page">
    <Link href="/docente/painel">← Voltar ao painel</Link>
    <span className="section-tag" style={{ display: 'inline-block', marginTop: 24 }}>ECONOMIA GAMEFLOWS</span>
    <h1>Conceder CaféCoins</h1>
    <p>CaféCoins são diferentes de XP e notas. Cada concessão precisa estar vinculada a um resultado publicado e fica registrada no extrato do aluno.</p>
    <form className="teacher-cafecoins-form" onSubmit={award}>
      <label>Resultado GameFlows publicado<select value={selectedKey} onChange={event => setSelectedKey(event.target.value)} required>
        <option value="">Selecione um resultado publicado</option>
        {results.map(result => <option key={resultKey(result)} value={resultKey(result)}>{result.studentName} · {result.caseTitle} · {result.className} · {date(result.publishedAt)}</option>)}
      </select></label>
      {selected && <div className="teacher-cafecoins-result-summary"><strong>{selected.studentName} · {selected.caseTitle}</strong><span>{selected.className} · {selected.completedGates} portões concluídos · {selected.approvedXp} XP aprovado · publicação em {date(selected.publishedAt)}</span></div>}
      <label>Quantidade de CaféCoins<input type="number" min={1} max={1_000_000} step={1} value={amount} onChange={event => setAmount(event.target.value)} required/></label>
      <label>Justificativa<input value={description} maxLength={240} onChange={event => setDescription(event.target.value)} required/></label>
      <button className="button button-primary" disabled={busy || !selected}>{busy ? 'Registrando…' : operation.current ? 'Tentar novamente' : 'Conceder CaféCoins'}</button>
      <p role="status">{message || (!results.length ? 'Ainda não há resultados publicados disponíveis para uma concessão.' : '')}</p>
    </form>
    <p className="teacher-security-note">Somente resultados publicados de turmas sob sua responsabilidade aparecem nesta lista. Administradores podem revisar resultados de todas as turmas.</p>
  </main>;
}
