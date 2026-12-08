import cardsJson from '../data/cards.json';
import { CardPool } from '../engine/CardPool';
import { Game } from '../engine/Game';
import { HttpSessionApi } from '../net/SessionApi';
import type { CardData } from '../engine/types';

/**
 * Composition root: the one place where concrete classes are chosen and wired together
 * (dependency injection). Starting wealth, class size, redraw mode and turn count are decided per
 * session by the instructor and by the server, so they are not configured here.
 */
export function createGame(): Game {
  const pool = CardPool.fromData(cardsJson as unknown as CardData[]);
  const storage = typeof sessionStorage === 'undefined' ? null : sessionStorage;
  return new Game(pool, { pollIntervalMs: 2_000 }, new HttpSessionApi(), storage);
}
