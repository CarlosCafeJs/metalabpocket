import type { ReactNode } from 'react';
import Link from 'next/link';

export default function GameFlowsRetroFrame({ children }: { children: ReactNode }) {
  return <div className="gameflows-teacher-frame gf3-teacher-frame">
    <header className="gameflows-teacher-masthead gf3-teacher-header">
      <Link href="/docente/painel" className="gameflows-return-link gf3-return-link"><span aria-hidden="true">←</span> Central do professor</Link>
      <Link href="/docente/gameflows" className="gameflows-shell-brand gf3-teacher-wordmark" aria-label="GameFlows — central de operações"><span>DCE / GAMEFLOWS</span><strong>Central de casos <i>Divisão de Casos Especiais</i></strong></Link>
      <span className="gameflows-operator-label gf3-operator-label"><span aria-hidden="true">●</span> CENTRAL DE OPERAÇÕES</span>
    </header>
    <div className="gf3-teacher-canvas">{children}</div>
  </div>;
}
