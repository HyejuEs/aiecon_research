import { Card } from './Card';
import type { CardData } from './types';

/** Holds every card loaded from JSON and exposes only the ones that are approved for play. */
export class CardPool {
  private constructor(private readonly cards: readonly Card[]) {}

  static fromData(rawCards: readonly CardData[]): CardPool {
    return new CardPool(rawCards.map((raw) => Card.fromData(raw)));
  }

  /** Cards that may enter the game (draft cards are filtered out). */
  approvedCards(): Card[] {
    return this.cards.filter((card) => card.status === 'approved');
  }

  get size(): number {
    return this.cards.length;
  }
}
