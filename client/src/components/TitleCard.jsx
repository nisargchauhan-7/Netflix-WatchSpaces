import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDuration } from '../lib/format.js';
import PosterArt from './PosterArt.jsx';

export function Poster({ title, className = '' }) {
  const [broken, setBroken] = useState(false);
  const showImage = Boolean(title.posterUrl) && !broken;
  return (
    <div className={`poster ${className}`}>
      {showImage
        ? <img className="poster-img" src={title.posterUrl} alt={`${title.name} poster`} loading="lazy" onError={() => setBroken(true)} />
        : <><PosterArt title={title} /><span className="poster-name">{title.name}</span></>}
      {title.hasTimeline ? <span className="badge">AI + Watch Space</span> : title.kind === 'series' && <span className="badge">Series</span>}
    </div>
  );
}

// The picture and the name open the title page. Any buttons passed as children sit below the link.
export default function TitleCard({ title, subtitle, children }) {
  return (
    <article className="title-card">
      <Link to={`/title/${title.id}`} className="card-link" aria-label={`${title.name}. Open details`}>
        <div className="poster-wrap"><Poster title={title} /><span className="poster-play" aria-hidden="true">▶</span></div>
        <div className="title-meta">
          <strong>{title.name}</strong>
          <span className="muted small">{(title.genres || []).join(' · ')}{title.year ? ` · ${title.year}` : ''} · {title.kind === 'series' ? `${formatDuration(title.durationSeconds)} per episode` : formatDuration(title.durationSeconds)}</span>
        </div>
      </Link>
      {(subtitle || children) && <div className="title-extra">{subtitle && <span className="why small">{subtitle}</span>}{children}</div>}
    </article>
  );
}
