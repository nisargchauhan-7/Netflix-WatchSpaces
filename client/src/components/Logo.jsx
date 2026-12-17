// Two playheads on one line: the product in one mark.
export function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--accent)" />
      <path d="M7 16h18" stroke="var(--accent-ink)" strokeWidth="2" strokeLinecap="round" opacity=".45" />
      <circle cx="13" cy="16" r="4.6" fill="var(--accent-ink)" />
      <circle cx="19.5" cy="16" r="4.6" fill="none" stroke="var(--accent-ink)" strokeWidth="2" />
    </svg>
  );
}

export default function Logo() {
  return <span className="brand"><LogoMark />WatchSpaces</span>;
}
