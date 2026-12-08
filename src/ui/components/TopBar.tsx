import type { ReactNode } from 'react';

interface TopBarProps {
  /** Right side content, e.g. the player name or an "Instructor view" tag. */
  right?: ReactNode;
}

/** Red application bar shown on every screen. */
export function TopBar({ right }: TopBarProps) {
  return (
    <header className="top-bar">
      <span className="top-bar__title">Diverging Trajectories</span>
      <span className="top-bar__right">{right}</span>
    </header>
  );
}
