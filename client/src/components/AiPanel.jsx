import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

const SUGGESTIONS = ['Who is this character?', 'What happened so far?', 'Tell me a fun fact'];

export default function AiPanel({ room, eventMap }) {
  const { aiFeed, send, isHost } = room;
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: 'end' }); }, [aiFeed.length]);

  async function ask(question) {
    if (!question.trim()) return;
    setBusy(true); setError(''); setQ('');
    const ack = await send('room.ai.ask', { question });
    if (!ack.ok) setError(ack.error);
    setBusy(false);
  }
  const label = (id) => { const e = eventMap[id]; return e ? `${e.name || e.term || e.type} · ${formatTime(e.ts)}` : id; };

  return (
    <div className="panel-body">
      <div className="messages" data-testid="ai-feed">
        {aiFeed.length === 0 && <p className="muted small">The co-pilot answers questions about what you have watched so far, and drops trivia cards as the story unfolds.</p>}
        {aiFeed.map((it) => (
          <div key={it.id} className={`ai-item ${it.kind}`}>
            {it.kind === 'answer' ? (
              <>
                <div className="muted small">{it.askedBy ? `${it.askedBy} asked` : 'Asked'}: “{it.question}”</div>
                <div className="ai-answer">{it.answer}</div>
                <div className="sources">
                  {(it.sourceEvents || []).length === 0 && <span className="chip warn">Not in this title's notes</span>}
                  {(it.sourceEvents || []).map((id) => <span key={id} className="chip" title={id}>{label(id)}</span>)}
                </div>
              </>
            ) : (
              <>
                <div className="muted small">{it.kind === 'pinned' ? '📌 Pinned by host' : '💡 Did you know'}{it.title ? ` · ${it.title}` : ''}{it.tsSeconds !== undefined ? ` · ${formatTime(it.tsSeconds)}` : ''}</div>
                <div>{it.text}</div>
                {isHost && it.kind === 'trivia' && <button className="btn ghost small" onClick={() => send('room.ai.pin', { eventId: it.eventId })}>Pin for everyone</button>}
              </>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {error && <div className="alert error small">{error}</div>}
      <div className="row wrap gap">{SUGGESTIONS.map((s) => <button key={s} className="chip btn-chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}</div>
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the AI co-pilot…" maxLength={300} aria-label="Ask the AI co-pilot" />
        <button className="btn primary" disabled={busy || !q.trim()}>{busy ? '…' : 'Ask'}</button>
      </form>
      {isHost && <button className="btn ghost small" onClick={() => send('room.ai.triviaRound')}>Trigger a trivia card</button>}
    </div>
  );
}
