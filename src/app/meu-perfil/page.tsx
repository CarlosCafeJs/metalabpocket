'use client';

import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';

type Profile = {
  id: string;
  fullName: string;
  email: string;
  bio: string;
  hasAvatar: boolean;
  class: { id: string; name: string; joinCode: string; responsibleTeacherName: string | null } | null;
};
type PendingRequest = {
  id: string;
  status: 'pending' | 'approved' | 'rejected' | 'conflict';
  requestedValue: { fullName?: string; bio?: string };
  avatarAction: 'replace' | 'remove' | null;
  createdAt: string;
};

const statusText: Record<PendingRequest['status'], string> = {
  pending: 'Aguardando aprovação do professor',
  approved: 'Última alteração aprovada',
  rejected: 'Última alteração recusada',
  conflict: 'Os dados mudaram; envie uma nova solicitação'
};

export default function StudentProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState<PendingRequest | null>(null);
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Carregando suas configurações…');

  async function load() {
    const response = await fetch('/api/student/profile', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar seu perfil.');
    setProfile(data.profile);
    setPending(data.pendingRequest ?? null);
    setFullName(data.profile.fullName);
    setBio(data.profile.bio ?? '');
    setMessage('');
  }

  useEffect(() => { void load().catch(error => setMessage(error.message)); }, []);

  async function submitChanges(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/student/profile', {
        method: 'PATCH', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, bio })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível enviar a solicitação.');
      setMessage('Solicitação enviada. Seu nome e sua descrição serão atualizados depois da aprovação.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível enviar a solicitação.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAvatar(action: 'replace' | 'remove') {
    if (action === 'replace' && !image) return;
    setBusy(true);
    setMessage('');
    try {
      const response = action === 'replace'
        ? await fetch('/api/student/instalab/profile', { method: 'PUT', credentials: 'same-origin', body: (() => { const form = new FormData(); form.set('image', image!); return form; })() })
        : await fetch('/api/student/instalab/profile', { method: 'DELETE', credentials: 'same-origin' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível enviar a solicitação da foto.');
      setImage(null);
      setMessage('Solicitação enviada. A foto será alterada depois da aprovação do professor.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível enviar a solicitação da foto.');
    } finally {
      setBusy(false);
    }
  }

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    setImage(event.target.files?.[0] || null);
  }

  const waiting = pending?.status === 'pending';

  return <AppShell eyebrow="CONFIGURAÇÕES DA CONTA" title="Meu Perfil" description="Peça alterações no seu nome, descrição ou foto. O professor responsável revisará cada solicitação.">
    {profile ? <div className="delivery-layout">
      <section className="delivery-form-card">
        <div className="delivery-card-heading">
          <span className="student-avatar student-profile-avatar">
            {profile.hasAvatar ? <img src={`/api/instalab/avatar/${profile.id}?v=${profile.id}`} alt="Foto atual do perfil"/> : profile.fullName.charAt(0).toUpperCase()}
          </span>
          <div><span className="teacher-kicker">CONFIGURAÇÕES PESSOAIS</span><h2>{profile.fullName}</h2></div>
        </div>
        <dl className="student-profile-details">
          <div><dt>E-mail</dt><dd>{profile.email}</dd></div>
          <div><dt>Turma atual</dt><dd>{profile.class?.name || 'Sem turma'}</dd></div>
          <div><dt>Professor responsável</dt><dd>{profile.class?.responsibleTeacherName || 'Solicitações enviadas à administração'}</dd></div>
        </dl>

        {pending && <div className={`profile-request-status status-${pending.status}`} role="status">
          <strong>{statusText[pending.status]}</strong>
          {pending.status === 'pending' && <small>Você pode enviar outra alteração depois desta revisão.</small>}
        </div>}

        <form className="delivery-form" onSubmit={submitChanges}>
          <label>Nome de exibição <small>2 a 120 caracteres · aparece nas atividades e conversas</small>
            <input value={fullName} maxLength={120} minLength={2} onChange={event => setFullName(event.target.value)} required disabled={waiting}/>
          </label>
          <label>Sobre mim <small>Opcional · até 500 caracteres</small>
            <textarea maxLength={500} rows={4} value={bio} onChange={event => setBio(event.target.value)} placeholder="Conte algo que gostaria que seus colegas soubessem." disabled={waiting}/>
          </label>
          <button className="button button-primary" disabled={busy || waiting}>{busy ? 'Enviando…' : 'Solicitar aprovação'}</button>
        </form>

        <label className="delivery-file-label">Foto de perfil <small>JPG, PNG ou WebP · até 2 MB · aprovada antes de aparecer</small>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} disabled={busy || waiting}/>
        </label>
        <div className="profile-photo-actions">
          <button type="button" className="button button-secondary" disabled={busy || waiting || !image} onClick={() => void submitAvatar('replace')}>Solicitar troca da foto</button>
          {profile.hasAvatar && <button type="button" className="button button-secondary" disabled={busy || waiting} onClick={() => void submitAvatar('remove')}>Solicitar remoção</button>}
        </div>
        <p className="delivery-message" role="status">{message}</p>
      </section>

      <aside className="delivery-list-card">
        <span className="section-tag">SUA COMUNIDADE</span><h2>Seu perfil acompanha você</h2>
        <p>Nome, descrição e foto aparecem no InstaFlow e nas conversas da turma depois de aprovados. E-mail e senha seguem os fluxos de segurança da conta.</p>
        {profile.class && <Link className="button button-secondary" href="/turmas">Ver Minha Turma</Link>}
        <Link className="button button-secondary" href="/instalab">Abrir InstaFlow</Link>
      </aside>
    </div> : <p role="status">{message}</p>}
  </AppShell>;
}
