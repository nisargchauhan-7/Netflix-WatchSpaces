import { useEffect, useState } from 'react';
import { formatTime } from '../lib/format.js';

// Shows an open group vote to everyone, and the host's "a variation point is coming up" offer.
export default function VotePanel({ room }) {
  const { vote, setVote, offer, setOffer, isHost, send, snapshot } = room;
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!vote) return undefined;
    const tick = () => setLeft(Math.max(0, Math.ceil((vote.closesAt - room.serverNow()) / 1000)));
    tick(); const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [vote, room]);

  async function cast(optionId) {
    setError('');
    const ack = await send('room.variation.vote', { variationId: vote.variationId, optionId });
    if (!ack.ok) setError(ack.error); else setVote({ ...vote, myVote: optionId });
  }
  const votingEnabled = snapshot && snapshot.room.settings.votingEnabled;

  if (vote) {
    const total = Object.values(vote.counts || {}).reduce((a, b) => a + b, 0) || 0;
    return (
      <section className="vote card" data-testid="vote">
        <div className="row between"><strong>Group vote</strong><span className="pill">{left}s left</span></div>
        <p className="muted small">Pick how this moment is captioned. The winner is applied for everyone at the same point in the video.</p>
        <div className="stack">
          {vote.options.map((o) => {
            const n = (vote.counts || {})[o.id] || 0;
            return (
              <button key={o.id} className={`vote-opt ${vote.myVote === o.id ? 'picked' : ''}`} onClick={() => cast(o.id)}>
                <span className="vote-bar" style={{ width: total ? `${(n / total) * 100}%` : '0%' }} />
                <span className="vote-label"><strong>{o.label}</strong>{o.text ? ` · “${o.text}”` : ''}</span>
                <span className="vote-n">{n}</span>
              </button>
            );
          })}
        </div>
        {error && <div className="alert error small">{error}</div>}
      </section>
    );
  }
  if (offer && isHost) {
    return (
      <section className="vote card" data-testid="offer">
        <div className="row between"><strong>Variation coming up at {formatTime(offer.tsSeconds)}</strong><button className="btn ghost small" onClick={() => setOffer(null)}>Dismiss</button></div>
        <p className="muted small">The co-pilot found an approved variation point. Choose how to handle it.</p>
        <div className="row wrap gap">
          {offer.votingEnabled && <button className="btn primary small" onClick={() => send('room.variation.start', { variationId: offer.variationId, durationMs: 15000 }).then((a) => { if (a.ok) setOffer(null); })}>Start 15s group vote</button>}
          {offer.options.map((o) => <button key={o.id} className="btn ghost small" onClick={() => send('room.variation.apply', { variationId: offer.variationId, optionId: o.id })}>Apply “{o.label}”</button>)}
        </div>
        {!votingEnabled && <p className="muted small">Voting is disabled for this room; you can apply an option directly.</p>}
      </section>
    );
  }
  return null;
}
