export default function PeoplePanel({ room }) {
  const { participants, isHost, myId, send } = room;
  const dot = { good: '#3ddc97', fair: '#ffd166', poor: '#ef476f', unknown: '#7a7a8c' };
  return (
    <div className="panel-body">
      <ul className="people" data-testid="people">
        {participants.map((p) => (
          <li key={p.userId}>
            <span className="dot" style={{ background: p.connected ? dot[p.quality] : '#444' }} title={p.connected ? `Connection: ${p.quality}` : 'Reconnecting'} />
            <span className="grow">{p.displayName}{p.userId === myId ? ' (you)' : ''}</span>
            {p.isHost && <span className="pill">host</span>}
            {p.muted && <span className="pill warn">muted</span>}
            {isHost && !p.isHost && (
              <span className="row gap">
                <button className="btn ghost small" onClick={() => send('room.mod.mute', { userId: p.userId, muted: !p.muted })}>{p.muted ? 'Unmute' : 'Mute'}</button>
                <button className="btn ghost small" onClick={() => send('room.mod.transferHost', { userId: p.userId })}>Make host</button>
                <button className="btn danger small" onClick={() => window.confirm(`Remove ${p.displayName}?`) && send('room.mod.remove', { userId: p.userId })}>Remove</button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
