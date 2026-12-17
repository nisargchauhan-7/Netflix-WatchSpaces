export default function Stars({ value = 0, onRate }) {
  return (
    <span className="stars" aria-label={`Rating ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= value ? 'star on' : 'star'} onClick={() => onRate && onRate(n)} aria-label={`Rate ${n}`}>★</button>
      ))}
    </span>
  );
}
