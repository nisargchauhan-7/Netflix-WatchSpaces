import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

const EMOJIS = ['👍', '❤️', '😂', '😮', '👏', '🔥', '😢'];

export default function ChatPanel({ room }) {
  const { messages, typing, send, socket, myId, myMuted } = room;
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const lastTyping = useRef(0);

  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: 'end' }); }, [messages.length]);

  async function submit(e) {
    e.preventDefault();
    const body = text.trim(); if (!body) return;
    setText(''); setError('');
    const ack = await send('room.chat.message', { body });
    if (!ack.ok) setError(ack.error);
  }
  const onChange = (e) => {
    setText(e.target.value);
    if (socket && Date.now() - lastTyping.current > 1500) { lastTyping.current = Date.now(); socket.emit('room.chat.typing'); }
  };
  const typers = Object.entries(typing).filter(([id]) => id !== myId).map(([, v]) => v.name);

  return (
    <div className="panel-body">
      <div className="messages" data-testid="chat-messages">
        {messages.length === 0 && <p className="muted small">No messages yet. Say hello!</p>}
        {messages.map((m) => (
          <div key={m.seq} className={m.userId === myId ? 'msg mine' : 'msg'}>
            <div className="msg-head"><strong>{m.displayName}</strong><span className="muted small mono">{formatTime(m.tsSeconds)}</span></div>
            <div className="msg-body">{m.body}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="typing small muted">{typers.length ? `${typers.join(', ')} ${typers.length > 1 ? 'are' : 'is'} typing…` : ' '}</div>
      <div className="emoji-bar">{EMOJIS.map((e) => <button key={e} className="emoji" onClick={() => send('room.reaction', { emoji: e })} aria-label={`React ${e}`}>{e}</button>)}</div>
      {error && <div className="alert error small">{error}</div>}
      <form className="row gap" onSubmit={submit}>
        <input value={text} onChange={onChange} maxLength={500} placeholder={myMuted ? 'You are muted by the host' : 'Message the room…'} disabled={myMuted} aria-label="Chat message" />
        <button className="btn primary" disabled={myMuted || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
