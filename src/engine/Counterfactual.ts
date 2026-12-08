import type { Deck } from './Deck';
import { PlayerState } from './PlayerState';
import type { Round } from './Round';

/** What a finished round would have looked like without one of its cards. */
export interface CounterfactualResult {
  /** Wealth after each step: [start, T1, T2, ...], same length as the real trajectory. */
  trajectory: number[];
  /** Later turns whose cards disappeared too, because they depended on the removed card. */
  droppedTurns: number[];
}

/**
 * "What if that card had never happened?"
 *
 * The finished round is replayed with the same rules and the same remaining cards, but the removed
 * turn is left empty. Recurring payments from other cards still arrive, a percentage card works on
 * the new (different) wealth, and a card whose chain rule no longer holds is dropped as well: take
 * out "you graduate with loans" and "loan forgiveness" can no longer happen either.
 *
 * Pass `removedTurn = 0` to replay the round unchanged (it must match the real trajectory).
 */
export function replayWithout(round: Round, deck: Deck, removedTurn: number): CounterfactualResult {
  const entries = round.log.activeEntries();
  let state = PlayerState.create(round.startingWealth, round.initialFlags);
  const trajectory = [state.wealth];
  const droppedTurns: number[] = [];

  for (let turn = 1; turn <= round.totalTurns; turn += 1) {
    state = state.applyOngoingEffects().state;
    const entry = entries.find((item) => item.turn === turn);
    const card = entry ? deck.cardById(entry.cardId) : undefined;
    if (card && turn !== removedTurn) {
      if (card.isEligible(state, new Set())) {
        state = card.applyTo(state, turn, round.totalTurns);
      } else {
        droppedTurns.push(turn);
      }
    }
    trajectory.push(state.wealth);
  }
  return { trajectory, droppedTurns };
}
