'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';

type Reply = { id: string; body: string; createdAt: string; studentId: string; authorName: string };
type Topic = { id: string; title: string; body: string; is_locked: boolean; createdAt: string; studentId: string; authorName: string; replies: Reply[] };
const date = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value));

export default function ForumPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Carregando o Fórum…');
  const [reply, setReply] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/student/forum', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar o Fórum.');
      const safeTopics = Array.isArray(data.topics)
        ? data.topics.map((topic: Topic) => ({ ...topic, replies: Array.isArray(topic.replies) ? topic.replies : [] }))
        : [];
      setTopics(safeTopics);
      setMessage(safeTopics.length ? '' : 'Ainda não há discussões nesta turma.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível carregar o Fórum.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setBusy(true);
    setMessage('');
    try {
      const form = new FormData(formElement);
      const response = await fetch('/api/student/forum', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: form.get('title'), body: form.get('body') })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível criar a discussão.');
      formElement.reset();
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível criar a discussão.');
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(topic: Topic) {
    const body = (reply[topic.id] || '').trim();
    if (!body) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/student/forum/${topic.id}`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível responder.');
      setReply(current => ({ ...current, [topic.id]: '' }));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível responder.');
    } finally {
      setBusy(false);
    }
  }

  return <AppShell eyebrow="CONVERSAS DA TURMA" title="Fórum" description="Tire dúvidas e converse sobre as atividades em discussões organizadas por tema.">
    <div className="forum-layout">
      <section className="delivery-form-card forum-compose-card">
        <div className="delivery-card-heading"><span className="delivery-icon">＋</span><div><span className="teacher-kicker">NOVA DISCUSSÃO</span><h2>Comece uma conversa</h2></div></div>
        <form className="delivery-form" onSubmit={create}>
          <label>Título<input name="title" minLength={4} maxLength={160} placeholder="Ex.: Como organizar a apresentação?" required/></label>
          <label>Contexto<textarea name="body" minLength={4} maxLength={4000} rows={5} placeholder="Explique sua dúvida ou compartilhe uma ideia." required/></label>
          <button className="button button-primary" disabled={busy}>{busy ? 'Publicando…' : 'Publicar discussão'}</button>
        </form>
      </section>

      <section className="delivery-list-card forum-feed-card">
        <div className="delivery-card-heading"><span className="delivery-icon">☰</span><div><span className="teacher-kicker">SUA TURMA</span><h2>Discussões recentes</h2></div></div>
        {topics.length ? <div className="forum-topic-list">{topics.map(topic => <article className="delivery-item forum-topic" key={topic.id}>
          <span className="section-tag forum-topic-meta">{topic.authorName} · {date(topic.createdAt)}</span>
          <h3>{topic.title}</h3>
          <p className="forum-topic-body">{topic.body}</p>
          <div className="forum-replies">{topic.replies.map(item => <article className="forum-reply" key={item.id}>
            <strong>{item.authorName}</strong><small>{date(item.createdAt)}</small><p>{item.body}</p>
          </article>)}</div>
          {!topic.is_locked && <form className="delivery-form forum-reply-form" onSubmit={event => { event.preventDefault(); void sendReply(topic); }}>
            <label>Responder<textarea rows={2} maxLength={4000} value={reply[topic.id] || ''} onChange={event => setReply(current => ({ ...current, [topic.id]: event.target.value }))} placeholder="Escreva uma resposta…"/></label>
            <button className="button button-secondary" disabled={busy || !reply[topic.id]?.trim()}>Responder</button>
          </form>}
        </article>)}</div> : <p role="status">{message}</p>}
        <p className="delivery-message" role="status">{message && topics.length ? message : ''}</p>
      </section>
    </div>
  </AppShell>;
}
