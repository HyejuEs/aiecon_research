import type { ReactNode } from 'react';
import { useGame } from '../GameContext';
import { StudentNav } from './StudentNav';
import { TopBar } from './TopBar';

interface PageProps {
  topBarRight?: ReactNode;
  /** Optional strip under the top bar (round progress). */
  strip?: ReactNode;
  /** Use the wider layout for results screens. */
  wide?: boolean;
  children: ReactNode;
}

/** Common page frame: top bar, optional strip, connection warning, centered content column. */
export function Page({ topBarRight, strip, wide = false, children }: PageProps) {
  const { game } = useGame();
  return (
    <div className="page">
      <TopBar right={topBarRight} />
      {strip}
      <StudentNav />
      {game.hasConnectionProblem && (
        <div className="connection-banner" role="alert">
          Connection to the class server was lost. Your game is safe on this device and will sync when it reconnects.
        </div>
      )}
      <main className={wide ? 'page__content page__content--wide' : 'page__content'}>{children}</main>
    </div>
  );
}
