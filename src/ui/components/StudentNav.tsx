import { useState } from 'react';
import { useGame } from '../GameContext';

/**
 * A row of buttons under the top bar: move freely between the rounds that are open and their
 * discussion pages, or play the round you are looking at again.
 */
export function StudentNav() {
  const { game } = useGame();
  const [error, setError] = useState('');
  const items = game.navItems;
  const viewed = game.viewedRound;
  const canRedo = viewed !== null && game.getRound(viewed) !== null && game.sessionStatus?.state !== 'closed';
  if (items.length === 0 || (items.length === 1 && items[0].active && !canRedo)) return null;

  const redo = async () => {
    if (viewed === null) return;
    const what = viewed === 3 ? 'Round 3 (you will pick a persona and what to give up again)' : `Round ${viewed}`;
    if (typeof window !== 'undefined' && !window.confirm(`Play ${what} again with new cards? Your current line for this round is replaced.`)) return;
    setError('');
    try {
      await game.redoRound(viewed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not restart this round.');
    }
  };

  return (
    <nav className="student-nav" aria-label="Go to">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={['student-nav__item', item.active ? 'student-nav__item--active' : '', item.current && !item.active ? 'student-nav__item--now' : ''].join(' ').trim()}
          aria-current={item.active ? 'page' : undefined}
          onClick={() => game.goTo(item)}
        >
          {item.label}
        </button>
      ))}
      {canRedo && (
        <button type="button" className="student-nav__item student-nav__redo" onClick={() => void redo()}>
          ↻ Redo Round {viewed}
        </button>
      )}
      {error && <span className="form-error" role="alert">{error}</span>}
    </nav>
  );
}
