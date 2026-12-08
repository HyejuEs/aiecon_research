import type { ReactNode } from 'react';
import { Penny } from './Penny';

interface RoundStripProps {
  roundNumber: number;
  title: string;
  /** Turns completed so far, used for the progress bar. */
  completedTurns: number;
  totalTurns: number;
  /** Text on the right, e.g. "Turn 2 of 4". */
  caption: string;
  /** Who walks along the bar (Penny, or the persona in Round 3). */
  walker?: ReactNode;
}

/** Shows which round is active and how far along it is; Penny walks along the bar one stop per turn. */
export function RoundStrip({ roundNumber, title, completedTurns, totalTurns, caption, walker }: RoundStripProps) {
  const percent = Math.round((completedTurns / totalTurns) * 100);
  return (
    <div className="round-strip">
      <span className="round-strip__title">Round {roundNumber} · {title}</span>
      <div className="round-strip__lane">
        <div className="round-strip__track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="round-strip__fill" style={{ width: `${percent}%` }} />
        </div>
        {Array.from({ length: totalTurns + 1 }, (_, index) => (
          <span key={index} className="round-strip__stop" style={{ left: `${(index / totalTurns) * 100}%` }} aria-hidden="true" />
        ))}
        <span className="round-strip__walker" style={{ left: `${percent}%` }} key={completedTurns} aria-hidden="true">
          {walker ?? <Penny size={34} />}
        </span>
      </div>
      <span className="round-strip__caption">{caption}</span>
    </div>
  );
}
