import { useEffect, useRef, useState } from 'react';

// A small, honest picture of the core mechanic: a guest drifts behind the host, then is nudged back.
// It is an illustration (values are for show), and it stays still when reduced motion is requested.
const STEPS = [4, 38, 96, 182, 120, 61, 22, 6];

export default function SyncDemo() {
  const [i, setI] = useState(0);
  const [pos, setPos] = useState(34);
  const reduced = useRef(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    if (reduced.current) return undefined;
    const id = setInterval(() => setI((n) => (n + 1) % STEPS.length), 900);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (reduced.current) return undefined;
    const id = setInterval(() => setPos((p) => (p >= 88 ? 12 : p + 0.55)), 100);
    return () => clearInterval(id);
  }, []);

  const drift = reduced.current ? 6 : STEPS[i];
  const guest = Math.max(0, pos - drift / 18);
  return (
    <div className="sync-demo" role="img" aria-label="Illustration: two viewers' playheads staying within a few milliseconds of each other, and an AI answer with its source.">
      <div className="screens">
        <div className="screen"><span>You, hosting</span></div>
        <div className="screen"><span>Guest, 2,000 km away</span></div>
      </div>
      <div className="timeline" aria-hidden="true">
        <div className="track" />
        <div className="head guest" style={{ left: `${guest}%`, transition: 'left .1s linear' }} />
        <div className="head host" style={{ left: `${pos}%`, transition: 'left .1s linear' }} />
      </div>
      <div className="readout"><span>Gap between the two screens</span><strong>{drift} ms</strong></div>
      <div className="stack" style={{ gap: '.5rem' }}>
        <div className="bubble q">Who is Frank?</div>
        <div className="bubble a">A flying squirrel who leads the three rodent bullies.<br /><span className="src">Source: Frank, 2:40</span></div>
      </div>
    </div>
  );
}
