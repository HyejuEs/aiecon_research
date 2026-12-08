/**
 * Penny, the guide: a little coin with a red cap. One small SVG so it can sit in a speech bubble
 * or walk along the round progress bar. The animation is plain CSS (see "Guide" in components.css).
 */
export function Penny({ size = 56, mood = 'happy' }: { size?: number; mood?: 'happy' | 'wow' }) {
  return (
    <svg className="penny" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Penny, your guide">
      <ellipse cx="32" cy="60" rx="17" ry="3.5" className="penny__shadow" />
      <g className="penny__body">
        <circle cx="32" cy="36" r="22" className="penny__coin" />
        <circle cx="32" cy="36" r="17" className="penny__ring" />
        <path d="M12 30 a20 20 0 0 1 40 0 Z" className="penny__cap" />
        <rect x="9" y="28" width="46" height="5" rx="2.5" className="penny__brim" />
        <circle cx="32" cy="15" r="3" className="penny__cap-dot" />
        <g className="penny__eyes">
          <ellipse cx="25" cy="40" rx="2.6" ry={mood === 'wow' ? 4 : 3.4} />
          <ellipse cx="39" cy="40" rx="2.6" ry={mood === 'wow' ? 4 : 3.4} />
        </g>
        {mood === 'wow' ? (
          <ellipse cx="32" cy="49" rx="3" ry="3.6" className="penny__mouth-open" />
        ) : (
          <path d="M26 47 q6 6 12 0" className="penny__mouth" />
        )}
      </g>
    </svg>
  );
}
