import type { Round } from '../../engine/Round';
import type { ChartStep } from '../charts/chartLayout';

/** The kept cards of a round as chart steps (turn 1 first). */
export function chartStepsOf(round: Round): ChartStep[] {
  return round.log
    .activeEntries()
    .sort((a, b) => a.turn - b.turn)
    .map((entry) => ({
      category: entry.category,
      text: entry.cardText,
      change: entry.wealthAfter - entry.wealthBefore,
      ongoing: entry.ongoingChange,
      startsOngoing: entry.startsOngoing !== null,
    }));
}
