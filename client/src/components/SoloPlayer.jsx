import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';
import { getPlayerPrefs, savePlayerPrefs } from '../lib/userStore.js';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const langName = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch (e) { return code; } };

export const SHORTCUTS = [
  ['Space or K', 'Play or pause'], ['J / L', 'Back or forward 10 seconds'], ['Left / Right', 'Back or forward 5 seconds'],
  ['Up / Down', 'Volume up or down'], ['M', 'Mute or unmute'], ['0 to 9', 'Jump to 0% to 90% of the video'],
  ['Home / End', 'Go to the start or the end'], [', and .', 'Step one frame back or forward (while paused)'],
  ['Shift + , and Shift + .', 'Slower or faster playback'], ['F', 'Full screen'], ['T', 'Theater mode (wider player)'],
  ['C', 'Subtitles on or off'], ['P', 'Picture in picture'], ['N / Shift + N', 'Next or previous episode'], ['?', 'Show this list'], ['Esc', 'Close menus'],
];

// A video player for watching alone. It sits in the page like a normal player; Theater makes it wider and Full screen fills the screen.
// Controls: play/pause, seeking with chapter marks, volume, speed, quality levels (when the title has an adaptive stream),
// subtitles, picture-in-picture, fullscreen, keyboard shortcuts, and "up next" for series.
export default function SoloPlayer({ title, subtitle, timeline, startAt, locale, onProgress, theater, onTheater, next, prev }) {
  const wrapRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const hideTimer = useRef(null);
  const prefs = useRef(getPlayerPrefs());
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(title.durationSeconds || 0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(prefs.current.volume);
  const [muted, setMuted] = useState(prefs.current.muted);
  const [rate, setRate] = useState(prefs.current.rate);
  const [levels, setLevels] = useState([]);
  const [level, setLevel] = useState(-1);
  const [autoHeight, setAutoHeight] = useState(0);
  const [source, setSource] = useState('file');
  const [note, setNote] = useState('');
  const [menu, setMenu] = useState('');
  const [subs, setSubs] = useState('off');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [showUi, setShowUi] = useState(true);
  const [full, setFull] = useState(false);
  const [ended, setEnded] = useState(false);
  const [hover, setHover] = useState(null);
  const [resumed, setResumed] = useState(0);
  const [help, setHelp] = useState(false);
  const [flash, setFlash] = useState('');
  const [countdown, setCountdown] = useState(0);
  const startAtRef = useRef(startAt);
  startAtRef.current = startAt;

  const chapters = useMemo(() => timeline.filter((e) => e.type === 'scene').sort((a, b) => a.ts - b.ts), [timeline]);
  const subLocales = useMemo(() => { const set = new Set(); timeline.filter((e) => e.type === 'subtitle').forEach((e) => Object.keys(e.alternates || {}).forEach((k) => set.add(k))); return [...set]; }, [timeline]);
  const hasSubs = timeline.some((e) => e.type === 'subtitle');
  const chapterNow = [...chapters].reverse().find((c) => time >= c.ts);
  const caption = useMemo(() => {
    if (subs === 'off') return '';
    const e = timeline.find((x) => x.type === 'subtitle' && time >= x.ts && time <= x.endTs);
    return e ? ((subs !== 'en' && e.alternates && e.alternates[subs]) || e.text) : '';
  }, [timeline, time, subs]);
  const flashTimer = useRef(null);
  const say = (t) => { setFlash(t); clearTimeout(flashTimer.current); flashTimer.current = setTimeout(() => setFlash(''), 900); };

  // ---- load the video whenever the source changes: adaptive stream first, plain file if that is unavailable ----------
  useEffect(() => {
    const v = videoRef.current; let dead = false;
    setEnded(false); setTime(0); setBuffered(0); setError(''); setNote(''); setBusy(true); setLevels([]); setLevel(-1); setAutoHeight(0); setCountdown(0);
    setResumed(startAtRef.current > 5 ? startAtRef.current : 0);
    const useFile = (why) => {
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      setLevels([]); setLevel(-1); setSource('file'); if (why) setNote(why);
      v.src = title.videoAssetUrl;
    };
    (async () => {
      if (!title.streamUrl) return useFile('');
      try {
        const { default: Hls } = await import('hls.js');
        if (dead) return undefined;
        if (Hls.isSupported()) {
          const hls = new Hls({ startLevel: -1 });
          hlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, (_, d) => { setLevels(d.levels.map((l, index) => ({ index, height: l.height })).filter((l) => l.height).sort((a, b) => b.height - a.height)); setSource('stream'); });
          hls.on(Hls.Events.LEVEL_SWITCHED, (_, d) => { const l = hls.levels[d.level]; if (l) setAutoHeight(l.height); });
          hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal && !dead) useFile('The adaptive stream could not be reached, so the standard file is playing. Quality choices are unavailable.'); });
          hls.loadSource(title.streamUrl); hls.attachMedia(v);
        } else if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = title.streamUrl; setSource('native'); }
        else useFile('');
      } catch (e) { if (!dead) useFile('Adaptive streaming could not start, so the standard file is playing.'); }
      return undefined;
    })();
    return () => { dead = true; if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; } };
  }, [title.streamUrl, title.videoAssetUrl]);

  useEffect(() => { const v = videoRef.current; if (v) { v.volume = volume; v.muted = muted; v.playbackRate = rate; } savePlayerPrefs({ volume, muted, rate }); }, [volume, muted, rate]);
  useEffect(() => { if (hlsRef.current) hlsRef.current.currentLevel = level; }, [level, levels]);
  useEffect(() => { const h = (e) => { const v = videoRef.current; if (v && Number.isFinite(e.detail)) { v.currentTime = e.detail; v.play().catch(() => {}); } }; window.addEventListener('solo-seek', h); return () => window.removeEventListener('solo-seek', h); }, []);

  const toggle = useCallback(() => { const v = videoRef.current; if (!v) return; if (v.paused || v.ended) v.play().catch(() => setPlaying(false)); else v.pause(); }, []);
  const seekBy = useCallback((d) => { const v = videoRef.current; if (v) { v.currentTime = Math.min(Math.max(0, v.currentTime + d), v.duration || Infinity); say(`${d > 0 ? '+' : ''}${d}s`); } }, []);
  const seekTo = (t) => { const v = videoRef.current; if (v) { v.currentTime = t; setTime(t); setEnded(false); } };
  const toggleFull = useCallback(() => { const el = wrapRef.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen(); }, []);
  const pip = useCallback(async () => { const v = videoRef.current; try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else if (v && document.pictureInPictureEnabled) await v.requestPictureInPicture(); } catch (e) { /* not available */ } }, []);
  const poke = useCallback(() => { setShowUi(true); clearTimeout(hideTimer.current); hideTimer.current = setTimeout(() => { if (videoRef.current && !videoRef.current.paused) { setShowUi(false); setMenu(''); } }, 2800); }, []);

  useEffect(() => { const onFs = () => setFull(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', onFs); return () => document.removeEventListener('fullscreenchange', onFs); }, []);

  // keyboard shortcuts (work anywhere on the page, except while typing)
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t.closest && t.closest('input[type=text], input[type=search], input[type=email], input[type=password], textarea, select, [contenteditable=true]')) return;
      const onRange = t.matches && t.matches('input[type=range]');
      const onButton = t.matches && t.matches('button, a, [role=menuitemradio]');
      const v = videoRef.current; const k = e.key; const lower = k.toLowerCase(); let used = true;
      if (k === ' ' || lower === 'k') { if (onButton && k === ' ') return; toggle(); say(v && v.paused ? '▶' : '❚❚'); }
      else if (k === 'ArrowLeft') { if (onRange) return; seekBy(-5); } else if (k === 'ArrowRight') { if (onRange) return; seekBy(5); }
      else if (lower === 'j') seekBy(-10); else if (lower === 'l') seekBy(10);
      else if (k === 'ArrowUp') { if (onRange) return; setMuted(false); setVolume((x) => { const n = Math.min(1, +(x + 0.1).toFixed(2)); say(`Volume ${Math.round(n * 100)}%`); return n; }); }
      else if (k === 'ArrowDown') { if (onRange) return; setVolume((x) => { const n = Math.max(0, +(x - 0.1).toFixed(2)); say(`Volume ${Math.round(n * 100)}%`); return n; }); }
      else if (lower === 'm') setMuted((m) => { say(m ? 'Sound on' : 'Muted'); return !m; });
      else if (/^[0-9]$/.test(k) && v && v.duration) { v.currentTime = (Number(k) / 10) * v.duration; say(`${Number(k) * 10}%`); }
      else if (k === 'Home' && v) { v.currentTime = 0; } else if (k === 'End' && v && v.duration) { v.currentTime = v.duration - 0.1; }
      else if (k === ',' && v && v.paused) { v.currentTime = Math.max(0, v.currentTime - 1 / 30); } else if (k === '.' && v && v.paused) { v.currentTime += 1 / 30; }
      else if (k === '<') setRate((r) => { const n = SPEEDS[Math.max(0, SPEEDS.indexOf(r) - 1)] || 1; say(`${n}×`); return n; });
      else if (k === '>') setRate((r) => { const n = SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(r) + 1)] || 1; say(`${n}×`); return n; });
      else if (lower === 'f') toggleFull(); else if (lower === 't' && onTheater) onTheater();
      else if (lower === 'p') pip();
      else if (lower === 'c' && hasSubs) setSubs((s) => (s === 'off' ? (locale && locale !== 'en' && subLocales.includes(locale) ? locale : 'en') : 'off'));
      else if (k === 'N' && prev) prev.go(); else if (lower === 'n' && next) next.go();
      else if (k === '?') setHelp((h) => !h);
      else if (k === 'Escape') { setMenu(''); setHelp(false); used = false; }
      else used = false;
      if (used) { e.preventDefault(); poke(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seekBy, toggleFull, pip, poke, hasSubs, locale, subLocales, onTheater, next, prev]);

  // report progress every 5 seconds while playing, and once more when leaving or changing episode
  const timeRef = useRef(0); const durRef = useRef(0); const endedRef = useRef(false);
  useEffect(() => {
    const id = setInterval(() => { const v = videoRef.current; if (v && !v.paused && v.duration) onProgress(v.currentTime, v.duration, false); }, 5000);
    // refs are already cleared when the page closes, so the last known position is kept in plain variables
    return () => { clearInterval(id); if (durRef.current && timeRef.current > 0) onProgress(timeRef.current, durRef.current, endedRef.current); timeRef.current = 0; durRef.current = 0; endedRef.current = false; };
  }, [onProgress]);
  useEffect(() => () => { clearTimeout(hideTimer.current); clearTimeout(flashTimer.current); }, []);

  // up next: a short countdown after an episode ends
  useEffect(() => {
    if (!ended || !next) return undefined;
    setCountdown(8);
    const id = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(id);
  }, [ended, next]);
  useEffect(() => { if (ended && next && countdown === 0 && endedRef.current) next.go(); }, [countdown]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = duration ? (time / duration) * 100 : 0;
  const qualityLabel = level === -1 ? (autoHeight ? `Auto (${autoHeight}p)` : 'Auto') : `${(levels.find((l) => l.index === level) || {}).height}p`;
  const volIcon = muted || volume === 0 ? '🔇' : volume < 0.5 ? '🔈' : '🔊';
  const pop = (name) => setMenu((m) => (m === name ? '' : name));

  return (
    <div className={`solo${showUi || !playing ? '' : ' hide-ui'}${full ? ' is-full' : ''}${theater ? ' is-theater' : ''}`} ref={wrapRef} onMouseMove={poke} onMouseLeave={() => playing && setShowUi(false)} data-testid="solo">
      <video
        ref={videoRef} playsInline preload="auto" data-testid="solo-video"
        onClick={toggle} onDoubleClick={toggleFull}
        onLoadedMetadata={(e) => { const v = e.currentTarget; setDuration(v.duration || title.durationSeconds); const s = startAtRef.current; if (s > 5 && s < v.duration - 10) v.currentTime = s; v.play().catch(() => setPlaying(false)); }}
        onPlay={() => { endedRef.current = false; setPlaying(true); setEnded(false); poke(); }} onPause={() => { setPlaying(false); setShowUi(true); }}
        onTimeUpdate={(e) => { const v = e.currentTarget; timeRef.current = v.currentTime; durRef.current = v.duration || 0; setTime(v.currentTime); if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1)); }}
        onWaiting={() => setBusy(true)} onCanPlay={() => setBusy(false)} onPlaying={() => setBusy(false)}
        onEnded={() => { endedRef.current = true; setEnded(true); setShowUi(true); onProgress(videoRef.current.duration, videoRef.current.duration, true); }}
        onError={() => { if (!hlsRef.current) setError('This video could not be loaded. Check your connection and try again.'); }}
      />
      {caption && <div className="caption solo-caption" data-testid="caption">{caption}</div>}
      {flash && <div className="solo-flash" aria-live="polite">{flash}</div>}
      {busy && !error && !ended && <div className="solo-spin" role="status" aria-label="Loading video" />}
      {error && <div className="overlay">{error}</div>}
      {!playing && !ended && !error && !busy && <button type="button" className="solo-bigplay" aria-label="Play" onClick={toggle}>▶</button>}
      {ended && (
        <div className="overlay solo-end">
          {next && <div>Up next: <strong>{next.label}</strong> in {Math.max(countdown, 0)}s</div>}
          <div className="row gap wrap" style={{ justifyContent: 'center' }}>
            {next && <button type="button" className="btn primary" onClick={next.go}>▶ Play next now</button>}
            {next && <button type="button" className="btn ghost" onClick={() => setCountdown(99)}>Cancel autoplay</button>}
            <button type="button" className={next ? 'btn ghost' : 'btn primary'} onClick={() => { seekTo(0); videoRef.current.play(); }}>↻ Watch again</button>
          </div>
        </div>
      )}
      {resumed > 0 && !ended && <div className="solo-toast">Resumed at {formatTime(resumed)}. <button type="button" className="linkish" onClick={() => { seekTo(0); setResumed(0); }}>Start over</button> <button type="button" className="linkish" aria-label="Dismiss" onClick={() => setResumed(0)}>✕</button></div>}
      {help && (
        <div className="solo-help" role="dialog" aria-label="Keyboard shortcuts">
          <div className="row between"><strong>Keyboard shortcuts</strong><button type="button" className="ico" aria-label="Close" onClick={() => setHelp(false)}>✕</button></div>
          <dl>{SHORTCUTS.map(([k, d]) => <div key={k}><dt>{k}</dt><dd>{d}</dd></div>)}</dl>
        </div>
      )}

      <div className="solo-top">
        <div className="solo-title"><strong>{title.name}</strong>{subtitle && <span> · {subtitle}</span>}{chapterNow && <span className="muted small"> · {chapterNow.name}</span>}</div>
      </div>
      {note && <div className="solo-note" role="status">{note}</div>}

      <div className="solo-bar">
        <div className="solo-seek" onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); setHover({ f, t: f * duration }); }} onMouseLeave={() => setHover(null)}>
          <div className="solo-track"><div className="solo-buffered" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} /><div className="solo-played" style={{ width: `${pct}%` }} />
            {chapters.map((c) => c.ts > 0 && <i key={c.id} className="solo-tick" style={{ left: `${(c.ts / duration) * 100}%` }} title={c.name} />)}
          </div>
          <input type="range" min={0} max={duration || 1} step={0.1} value={time} aria-label="Seek" aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`} onChange={(e) => seekTo(Number(e.target.value))} />
          {hover && <span className="solo-tip" style={{ left: `${hover.f * 100}%` }}>{formatTime(hover.t)}{(() => { const c = [...chapters].reverse().find((x) => hover.t >= x.ts); return c ? ` · ${c.name}` : ''; })()}</span>}
        </div>
        <div className="solo-row">
          <button type="button" className="ico" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
          {next && <button type="button" className="ico" onClick={next.go} aria-label="Next episode">⏭</button>}
          <button type="button" className="ico" onClick={() => seekBy(-10)} aria-label="Back 10 seconds">↺10</button>
          <button type="button" className="ico" onClick={() => seekBy(10)} aria-label="Forward 10 seconds">10↻</button>
          <span className="solo-vol">
            <button type="button" className="ico" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'}>{volIcon}</button>
            <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Volume" onChange={(e) => { const x = Number(e.target.value); setVolume(x); setMuted(x === 0); }} />
          </span>
          <span className="mono small solo-time">{formatTime(time)} / {formatTime(duration)}</span>
          <span className="grow" />
          {hasSubs && (
            <span className="solo-pop">
              <button type="button" className="ico text" aria-haspopup="menu" aria-expanded={menu === 'subs'} onClick={() => pop('subs')}>CC {subs === 'off' ? 'Off' : subs.toUpperCase()}</button>
              {menu === 'subs' && <div className="solo-menu" role="menu" aria-label="Subtitles">{['off', 'en', ...subLocales.filter((l) => l !== 'en')].map((l) => <button key={l} type="button" role="menuitemradio" aria-checked={subs === l} onClick={() => { setSubs(l); setMenu(''); }}>{l === 'off' ? 'Off' : l === 'en' ? 'English' : langName(l)}</button>)}</div>}
            </span>
          )}
          <span className="solo-pop">
            <button type="button" className="ico text" aria-haspopup="menu" aria-expanded={menu === 'speed'} onClick={() => pop('speed')}>{rate}×</button>
            {menu === 'speed' && <div className="solo-menu" role="menu" aria-label="Playback speed">{SPEEDS.map((s) => <button key={s} type="button" role="menuitemradio" aria-checked={rate === s} onClick={() => { setRate(s); setMenu(''); }}>{s === 1 ? 'Normal' : `${s}×`}</button>)}</div>}
          </span>
          <span className="solo-pop">
            <button type="button" className="ico text" aria-haspopup="menu" aria-expanded={menu === 'quality'} onClick={() => pop('quality')}>{levels.length ? qualityLabel : 'Original'}</button>
            {menu === 'quality' && (
              <div className="solo-menu" role="menu" aria-label="Video quality">
                {levels.length ? (<>
                  <button type="button" role="menuitemradio" aria-checked={level === -1} onClick={() => { setLevel(-1); setMenu(''); }}>Auto{autoHeight ? ` (${autoHeight}p now)` : ''}</button>
                  {levels.map((l) => <button key={l.index} type="button" role="menuitemradio" aria-checked={level === l.index} onClick={() => { setLevel(l.index); setMenu(''); }}>{l.height}p</button>)}
                </>) : <span className="solo-menu-note">This video is one file, so there is only one quality ({source === 'native' ? 'chosen by your browser' : 'original'}).</span>}
              </div>
            )}
          </span>
          <button type="button" className="ico text" onClick={() => setHelp((h) => !h)} aria-label="Keyboard shortcuts">?</button>
          {document.pictureInPictureEnabled && <button type="button" className="ico" onClick={pip} aria-label="Picture in picture">⧉</button>}
          {onTheater && !full && <button type="button" className="ico" onClick={onTheater} aria-label={theater ? 'Default view' : 'Theater mode'} aria-pressed={Boolean(theater)}>{theater ? '▭' : '▬'}</button>}
          <button type="button" className="ico" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'}>{full ? '⤡' : '⛶'}</button>
        </div>
      </div>
    </div>
  );
}
