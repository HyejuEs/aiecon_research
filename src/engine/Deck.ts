import type { Card } from './Card';
import type { PlayerState } from './PlayerState';
import type { SeededRandom } from './SeededRandom';

/**
 * Builds the list of cards that are eligible right now and draws one of them at random.
 * (Week 1 design: "deck builder" + "draw" components.)
 */
export class Deck {
  constructor(private readonly cards: readonly Card[]) {}

  /** Finds a card by id (used to replay a round without one of its cards). */
  cardById(id: string): Card | undefined {
    return this.cards.find((card) => card.id === id);
  }

  /** Cards the player may draw now, minus any explicitly excluded (discarded this turn). */
  eligibleCards(
    player: PlayerState,
    drawnIds: ReadonlySet<string>,
    excludedIds: ReadonlySet<string> = new Set(),
  ): Card[] {
    return this.cards.filter(
      (card) => !excludedIds.has(card.id) && card.isEligible(player, drawnIds),
    );
  }

  /** Draws one eligible card using the seeded generator (reproducible). */
  draw(
    player: PlayerState,
    drawnIds: ReadonlySet<string>,
    excludedIds: ReadonlySet<string>,
    rng: SeededRandom,
  ): Card {
    let candidates = this.eligibleCards(player, drawnIds, excludedIds);
    if (candidates.length === 0) {
      // Fallback 1: relax the "no duplicates" rule instead of getting stuck.
      candidates = this.eligibleCards(player, new Set(), excludedIds);
    }
    if (candidates.length === 0) {
      // Fallback 2: allow the card that was just discarded (the chain rules still apply).
      candidates = this.eligibleCards(player, new Set());
    }
    return rng.pick(candidates);
  }
}
