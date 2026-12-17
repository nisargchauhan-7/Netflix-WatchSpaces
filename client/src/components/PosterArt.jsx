import { GENRE_COLORS } from '../lib/format.js';

// Original generated artwork for titles that have no poster image. The picture is chosen from the title's
// name and genres, so a title always looks the same. It is not copied from any real poster.
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; };

export default function PosterArt({ title }) {
  const h = hash(title.name || 'title');
  const c1 = GENRE_COLORS[(title.genres || [])[0]] || '#e5484d';
  const c2 = GENRE_COLORS[(title.genres || [])[1]] || '#2a2540';
  const motif = h % 4;
  const rot = (h >> 3) % 60 - 30;
  const x = 40 + ((h >> 5) % 120);
  const id = `g${h}`;
  return (
    <svg className="poster-art" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></linearGradient>
      </defs>
      <rect width="200" height="300" fill={`url(#${id})`} />
      {motif === 0 && <><circle cx={x} cy="105" r="62" fill="#fff" opacity=".22" /><rect y="170" width="200" height="130" fill="#000" opacity=".22" /></>}
      {motif === 1 && <g transform={`rotate(${rot} 100 150)`} fill="#fff">{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={-60 + i * 48} y="-40" width="18" height="400" opacity={0.08 + (i % 3) * 0.06} />)}</g>}
      {motif === 2 && <g fill="none" stroke="#fff" opacity=".24">{[24, 46, 70, 96, 124].map((r) => <circle key={r} cx={x} cy="110" r={r} strokeWidth="3" />)}</g>}
      {motif === 3 && <g fill="#fff" opacity=".2">{Array.from({ length: 7 * 5 }, (_, i) => <circle key={i} cx={20 + (i % 7) * 27} cy={24 + Math.floor(i / 7) * 27} r={2 + ((h >> (i % 11)) & 3)} />)}</g>}
    </svg>
  );
}
