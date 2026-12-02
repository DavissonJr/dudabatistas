/** Pokébola rosa/roxa — o "love ball" da Duda. */
export default function Pokeball({
  size = 48,
  className = "",
  variant = "duda",
}: {
  size?: number;
  className?: string;
  variant?: "duda" | "classic" | "gold";
}) {
  const id = `pb-${variant}`;
  const top =
    variant === "classic" ? ["#ff6b6b", "#e11d48"] : variant === "gold" ? ["#ffe58a", "#f5b700"] : ["#ff7ac6", "#a855f7"];
  return (
    <svg
      className={`pokeball ${className}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-top`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={top[0]} />
          <stop offset="1" stopColor={top[1]} />
        </linearGradient>
        <linearGradient id={`${id}-bottom`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9e2f5" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill={`url(#${id}-bottom)`} stroke="#1b1030" strokeWidth="6" />
      <path d="M4 50a46 46 0 0 1 92 0z" fill={`url(#${id}-top)`} stroke="#1b1030" strokeWidth="6" />
      <path d="M14 30 a40 40 0 0 1 22 -18" stroke="rgba(255,255,255,.55)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="4" y="46" width="92" height="8" fill="#1b1030" />
      <circle cx="50" cy="50" r="15" fill="#fff" stroke="#1b1030" strokeWidth="6" />
      <circle className="pokeball-btn" cx="50" cy="50" r="6" fill="#f6f0ff" stroke="#c9b8e8" strokeWidth="2" />
    </svg>
  );
}
