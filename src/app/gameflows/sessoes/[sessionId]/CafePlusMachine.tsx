'use client';

import { useEffect, useRef, useState } from 'react';

type CafePlus = { released: true; claimed: boolean; hint?: string };
type Props = { sessionId: string; gateId: string; cafePlus: CafePlus; disabled?: boolean; onClaimed: () => void };

export default function CafePlusMachine({ sessionId, gateId, cafePlus, disabled = false, onClaimed }: Props) {
  const [preparing, setPreparing] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [showHint, setShowHint] = useState(cafePlus.claimed);
  const [error, setError] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  useEffect(() => { if (cafePlus.claimed && !preparing) setShowHint(true); }, [cafePlus.claimed, preparing]);

  function finishPreparation() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setPreparing(false);
    setShowHint(true);
    onClaimed();
  }

  async function claim() {
    if (disabled || preparing || requestBusy || showHint) return;
    setError('');
    setRequestBusy(true);
    try {
      const response = await fetch(`/api/student/gameflows/sessions/${sessionId}/cafe-plus`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gateId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'A máquina não conseguiu preparar sua pista.');
      setPreparing(true);
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      timer.current = window.setTimeout(finishPreparation, reducedMotion ? 0 : 900);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'A máquina não conseguiu preparar sua pista.');
    } finally {
      setRequestBusy(false);
    }
  }

  if (showHint && cafePlus.hint) return <aside className="gameflows-cafe-plus-note" aria-live="polite">
    <strong><span className="gameflows-cafe-plus-stamp">CAFÉ PLUS</span><span> — Energize seu pensamento.</span></strong>
    <p>{cafePlus.hint}</p>
  </aside>;

  return <section className={`gameflows-cafe-plus${preparing ? ' is-preparing' : ''}`} aria-label="Máquina de café com pista bônus">
    <div className="gameflows-cafe-machine" aria-hidden="true"><span className="gameflows-cafe-machine-brand">CAFÉ PLUS</span><span className="gameflows-cafe-machine-display">{preparing ? 'PREPARANDO' : 'PRONTA'}</span><span className="gameflows-cafe-cup">▰</span><span className="gameflows-cafe-machine-light"/></div>
    <div className="gameflows-cafe-copy"><span className="section-tag">PISTA BÔNUS LIBERADA</span><h3>A máquina está pronta.</h3><p>Uma pista particular para este desafio.</p>{error && <p className="gameflows-cafe-error" role="alert">{error}</p>}
      {preparing ? <div className="gameflows-cafe-actions"><span role="status">Servindo seu café…</span><button type="button" className="button button-secondary" onClick={finishPreparation}>Pular animação</button></div> : <button type="button" className="button button-secondary" disabled={disabled||requestBusy} onClick={()=>void claim()}>{disabled ? 'Aguarde a revisão' : requestBusy?'Registrando o resgate…':'Preparar Café Plus'}</button>}
    </div>
  </section>;
}
