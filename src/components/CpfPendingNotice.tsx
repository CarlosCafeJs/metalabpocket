'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export function CpfPendingNotice({
  status,
  expiresAt,
  secondsRemaining,
  href
}: {
  status?: 'complete' | 'pending' | 'expired' | 'unknown';
  expiresAt?: string | null;
  secondsRemaining?: number | null;
  href?: string;
}) {
  const [remaining, setRemaining] = useState<number | null>(secondsRemaining ?? null);

  useEffect(() => {
    setRemaining(secondsRemaining ?? null);
    if (status !== 'pending' || secondsRemaining == null) return;
    const startedAt = performance.now();
    const update = () => setRemaining(Math.max(0, secondsRemaining - Math.floor((performance.now() - startedAt) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, secondsRemaining, status]);

  if (status !== 'pending') return null;

  const seconds = Math.max(0, remaining ?? 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const timeLeft = seconds < 60
    ? 'menos de 1 minuto'
    : hours > 0
      ? hours + 'h ' + String(minutes).padStart(2, '0') + 'min'
      : minutes + ' min';

  return (
    <aside className="cpf-pending-notice" role="status">
      <span aria-hidden="true">!</span>
      <p><strong>Seu CPF está pendente. Informe-o para manter seu acesso.</strong><small>Prazo restante: {timeLeft}.</small></p>
      {href && href !== '/regularizar-cpf'
        ? <a href={href} target="_blank" rel="noreferrer">Regularizar CPF <span aria-hidden="true">↗</span></a>
        : <Link href="/regularizar-cpf">Regularizar CPF <span aria-hidden="true">→</span></Link>}
    </aside>
  );
}
