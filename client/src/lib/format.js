export function formatTime(seconds) {
  const t = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(seconds) {
  const m = Math.round((seconds || 0) / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export const GENRE_COLORS = {
  Animation: '#ff8a5b', Fantasy: '#b583ff', 'Sci-Fi': '#4cc9f0', Comedy: '#ffd166', Drama: '#ef476f',
  Thriller: '#8d99ae', Documentary: '#06d6a0', Action: '#f94144', Romance: '#ff6fb5', Family: '#90be6d',
};

// Posters are generated from the title's first genre, so no image files are needed.
export function posterGradient(title) {
  const c1 = GENRE_COLORS[(title.genres || [])[0]] || '#e5484d';
  const c2 = GENRE_COLORS[(title.genres || [])[1]] || '#1b1b26';
  return `linear-gradient(140deg, ${c1} 0%, ${c2} 100%)`;
}

// A title can be played if it has its own video or any episode with a video (the server works this out for the list).
export const isPlayable = (t) => Boolean(t && (t.playable ?? t.videoAssetUrl));
export const roleLabel = (role) => (role === 'admin' ? 'Admin' : 'Member');
