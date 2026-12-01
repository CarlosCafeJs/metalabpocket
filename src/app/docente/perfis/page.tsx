'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type ProfileRequest = {
  id: string;
  studentId: string;
  studentName: string;
  classId: string | null;
  className: string | null;
  previousValue: { fullName: string; bio: string; hasAvatar: boolean };
  requestedValue: { fullName?: string; bio?: string };
  avatarAction: 'replace' | 'remove' | null;
  avatarMimeType: string | null;
  createdAt: string;
};

export default function TeacherProfileRequestsPage() {
  const [requests, setRequests] = useState<ProfileRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const response = await fetch('/api/teacher/student-profile-requests', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as solicitações.');
    setRequests(Array.isArray(data.requests) ? data.requests : []);
  }, []);

  useEffect(() => {
    void load().catch(error => setMessage(error instanceof Error ? error.message : 'Não foi possível carregar as solicitações.')).finally(() => setLoading(false));
  }, [load]);

  async function review(request: ProfileRequest, action: 'approve' | 'reject') {
    setBusyId(request.id);
    setMessage('');
    try {
      const response = await fetch(`/api/teacher/student-profile-requests/${request.id}`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível revisar a solicitação.');
      await load();
      setMessage(action === 'approve' ? `Alterações de ${request.studentName} aprovadas.` : `Solicitação de ${request.studentName} recusada.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível revisar a solicitação.');
    } finally {
      setBusyId('');
    }
  }

  return <main className="teacher-page student-profile-requests-page">
    <Link href="/docente/painel">← Voltar ao painel</Link>
    <span className="section-tag" style={{ display: 'inline-block', marginTop: 24 }}>REVISÃO DE CONTA</span>
    <h1>Solicitações de perfil</h1>
    <p>Revise nome, descrição e foto dos alunos das suas turmas. Alterações de e-mail e senha seguem fluxos separados de segurança.</p>
    {message && <div className="teacher-alert" role="status">{message}</div>}
    {loading ? <div className="teacher-loading">Carregando solicitações…</div> : requests.length ? <section className="profile-request-list">
      {requests.map(request => <article className="profile-request-card" key={request.id}>
        <header><div><span className="teacher-kicker">{request.className || 'Sem turma atribuída'}</span><h2>{request.studentName}</h2></div><small>{new Date(request.createdAt).toLocaleString('pt-BR')}</small></header>
        {request.requestedValue.fullName !== undefined && <p><strong>Nome:</strong> {request.previousValue.fullName} → <strong>{request.requestedValue.fullName}</strong></p>}
        {request.requestedValue.bio !== undefined && <p><strong>Descrição:</strong><span className="profile-request-value">{request.previousValue.bio || 'Sem descrição'}</span><span aria-hidden="true"> → </span><span className="profile-request-value"><strong>{request.requestedValue.bio || 'Remover descrição'}</strong></span></p>}
        {request.avatarAction === 'replace' && <div className="profile-request-photo"><strong>Nova foto</strong><img src={`/api/teacher/student-profile-requests/${request.id}/avatar`} alt={`Foto solicitada por ${request.studentName}`} loading="lazy"/></div>}
        {request.avatarAction === 'remove' && <p><strong>Foto:</strong> solicitação para remover a foto atual.</p>}
        <div className="profile-request-actions">
          <button className="button button-primary" type="button" disabled={busyId === request.id} onClick={() => void review(request, 'approve')}>{busyId === request.id ? 'Salvando…' : 'Aprovar'}</button>
          <button className="button button-secondary" type="button" disabled={busyId === request.id} onClick={() => void review(request, 'reject')}>Recusar</button>
        </div>
      </article>)}
    </section> : <section className="teacher-subsection"><h2>Nenhuma solicitação aguardando</h2><p>As alterações enviadas pelos alunos aparecerão aqui.</p></section>}
  </main>;
}
