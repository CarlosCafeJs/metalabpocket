import type { ReactNode } from 'react';
import Link from 'next/link';

export default function GameFlowsRetroFrame({ children }: { children: ReactNode }) {
  return <div className="gameflows-teacher-frame">
    <header className="gameflows-teacher-masthead">
      <Link href="/docente/painel" className="gameflows-return-link"><span aria-hidden="true">←</span> Central do professor</Link>
      <div className="gameflows-shell-brand"><span>DIVISÃO DE CASOS ESPECIAIS · 1986</span><strong>GameFlows <i>Retro Detective Club</i></strong></div>
      <span className="gameflows-operator-label">SALA DE OPERAÇÕES</span>
    </header>
    {children}
  </div>;
}
