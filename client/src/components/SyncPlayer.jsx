import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

// Video player kept in sync with the room.
//  - Host: normal controls; play/pause/seek are sent to the server (the source of truth).
//  - Everyone else: no controls; mirrors the server state and reports its position every 2s so the
//    server can nudge it back (gentle playback-rate change for small drift, a seek for big drift).
export default function SyncPlayer({ room, title, timeline, locale }) {
  const { socket, isHost, snapshot, send, serverNow, rttRef, hostDisconnected, applied, reactions, myId } = room;
  const videoRef = useRef(null);
  const suppressUntil = useRef(0); // ignore the video events caused by our own programmatic changes
  const lastState = useRef(null);
  const seekPending = useRef(false);
  const bufferPending = useRef(false);
  const rateTimer = useRef(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [muted, setMuted] = useState(true);
  const [caption, setCaption] = useState('');
  const [sync, setSync] = useState({ drift: 0, action: 'none' });
  const [clock, setClock] = useState(0);

  const apply = useCallback((s) => {
    const v = videoRef.current;
    lastState.current = s;
    if (!v || v.readyState < 1) return; // re-applied on loadedmetadata
    const elapsed = s.status === 'playing' ? (serverNow() - s.serverTime) / 1000 : 0;
    const target = s.positionSeconds + elapsed;
    suppressUntil.current = Date.now() + 900;
    if (Math.abs(v.currentTime - target) > 0.3) v.currentTime = target;
    if (s.status === 'playing') v.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
    else v.pause();
  }, [serverNow]);

  // initial state on join / reconnect
  useEffect(() => { if (snapshot) apply(snapshot.state); }, [snapshot, apply]);

  // live playback updates from the host
  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = (m) => {
      const p = m.payload;
      if (isHost && p.issuedBy === myId) return; // our own action echoed back
      apply({ status: p.status, positionSeconds: p.positionSeconds, serverTime: p.serverTime });
    };
    socket.on('room.playback.update', onUpdate);
    return () => socket.off('room.playback.update', onUpdate);
  }, [socket, apply, isHost, myId]);

  // drift reports (participants only)
  useEffect(() => {
    if (isHost) return undefined;
    const report = async () => {
      const v = videoRef.current;
      if (!v || v.readyState < 2 || hostDisconnected) return;
      const c = await send('room.sync.report', { position: v.currentTime, rtt: rttRef.current });
      if (!c || !c.ok) return;
      setSync({ drift: c.drift || 0, action: c.action });
      if (c.action === 'rate') {
        v.playbackRate = c.rate;
        clearTimeout(rateTimer.current);
        rateTimer.current = setTimeout(() => { v.playbackRate = 1; }, c.durationMs);
      } else if (c.action === 'seek') {
        suppressUntil.current = Date.now() + 900;
        v.currentTime = c.targetPosition;
      }
    };
    const first = setTimeout(report, 800);
    const id = setInterval(report, 2000);
    return () => { clearTimeout(first); clearInterval(id); clearTimeout(rateTimer.current); };
  }, [isHost, send, rttRef, hostDisconnected]);

  // captions: authored subtitle lines (per-locale alternates) and the winner of any applied variation
  useEffect(() => {
    const id = setInterval(() => {
      const v = videoRef.current; if (!v) return;
      const t = v.currentTime; setClock(t);
      const vp = timeline.find((e) => e.type === 'variationPoint' && applied[e.variationId] && t >= e.ts && t <= e.endTs);
      if (vp) { const o = vp.options.find((x) => x.id === applied[vp.variationId]); setCaption(o ? (o.text || o.label) : ''); return; }
      const sub = timeline.find((e) => e.type === 'subtitle' && t >= e.ts && t <= e.endTs);
      setCaption(sub ? ((sub.alternates && sub.alternates[locale]) || sub.text) : '');
    }, 250);
    return () => clearInterval(id);
  }, [timeline, applied, locale]);

  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);

  // host -> server
  const hostEmit = (state) => {
    const v = videoRef.current;
    if (!isHost || !v || Date.now() < suppressUntil.current || hostDisconnected) return;
    send('room.playback.update', { state, positionSeconds: v.currentTime });
  };

  return (
    <div className="player">
      <div className="video-wrap">
        <video
          ref={videoRef}
          src={title.videoAssetUrl}
          controls={isHost}
          muted
          playsInline
          preload="auto"
          data-testid="video"
          onLoadedMetadata={() => lastState.current && apply(lastState.current)}
          onPlay={() => hostEmit('play')}
          onPause={() => { const v = videoRef.current; if (v && !v.ended && !v.seeking) hostEmit('pause'); }}
          onSeeking={() => { if (isHost && Date.now() >= suppressUntil.current) { seekPending.current = true; hostEmit('seek'); } }}
          onSeeked={() => { if (seekPending.current) { seekPending.current = false; send('room.playback.update', { state: 'seekDone', positionSeconds: videoRef.current.currentTime }); } }}
          onWaiting={() => { if (isHost) { bufferPending.current = true; hostEmit('bufferStart'); } }}
          onPlaying={() => { if (isHost && bufferPending.current) { bufferPending.current = false; send('room.playback.update', { state: 'bufferEnd', positionSeconds: videoRef.current.currentTime }); } }}
        />
        {caption && <div className="caption" data-testid="caption">{caption}</div>}
        {hostDisconnected && <div className="overlay">Host disconnected. Playback is paused until they return or a new host is chosen.</div>}
        {needsTap && !hostDisconnected && (
          <button className="overlay tap" onClick={() => { setNeedsTap(false); if (lastState.current) apply(lastState.current); }}>Tap to start synced playback</button>
        )}
        <div className="reactions-float" aria-hidden="true">{reactions.map((r) => <span key={r.id} className="float-emoji">{r.emoji}</span>)}</div>
      </div>
      <div className="player-bar">
        <span className="pill">{isHost ? 'You control playback' : 'Host controls playback'}</span>
        <span className="muted small mono">{formatTime(clock)} / {formatTime(title.durationSeconds)}</span>
        {!isHost && <span className="muted small mono" data-testid="drift">drift {Math.round(sync.drift * 1000)} ms{sync.action !== 'none' ? ` · ${sync.action}` : ''}</span>}
        <button className="btn ghost small" onClick={() => setMuted((m) => !m)}>{muted ? '🔇 Unmute' : '🔊 Mute'}</button>
      </div>
    </div>
  );
}
