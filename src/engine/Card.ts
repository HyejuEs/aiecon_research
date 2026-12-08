import { CardEffect } from './effects/CardEffect';
import { EffectFactory } from './effects/EffectFactory';
import { FixedEffect } from './effects/FixedEffect';
import type { PlayerState } from './PlayerState';
import type {
  CardData,
  CardStatus,
  CategoryId,
  FlagMap,
  FlagName,
  Lens,
} from './types';

/**
 * One scenario card. A Card knows its own text, category and effect, and can decide
 * whether it is allowed to be drawn for a given player (eligibility rules).
 */
export class Card {
  constructor(
    readonly id: string,
    readonly category: CategoryId,
    readonly lens: Lens,
    readonly text: string,
    readonly effect: CardEffect,
    readonly requires: FlagMap,
    readonly blocksIf: FlagMap,
    readonly setsFlags: FlagMap,
    readonly repeatable: boolean,
    readonly status: CardStatus,
  ) {}

  /** Builds a Card (with its CardEffect object) from the JSON description. */
  static fromData(data: CardData): Card {
    return new Card(
      data.id,
      data.category,
      data.lens,
      data.text,
      EffectFactory.create(data.effect),
      data.requires ?? {},
      data.blocksIf ?? {},
      data.setsFlags ?? {},
      data.repeatable ?? false,
      data.status,
    );
  }

  /** True when the effect is more than a plain amount (so the UI shows an extra effect label). */
  get hasComplexEffect(): boolean {
    return !(this.effect instanceof FixedEffect);
  }

  /**
   * Eligibility rules:
   * 1. Only approved cards can be drawn.
   * 2. A non-repeatable card cannot be drawn twice in a round.
   * 3. All `requires` flags must match (e.g. divorce requires married).
   * 4. The card is blocked when all `blocksIf` flags match (e.g. "stable job" while employed).
   */
  isEligible(player: PlayerState, alreadyDrawnIds: ReadonlySet<string>): boolean {
    if (this.status !== 'approved') return false;
    if (!this.repeatable && alreadyDrawnIds.has(this.id)) return false;
    if (!Card.flagsMatch(this.requires, player)) return false;
    if (Object.keys(this.blocksIf).length > 0 && Card.flagsMatch(this.blocksIf, player)) {
      return false;
    }
    return true;
  }

  /**
   * The state after this card is applied on `turn`: its effect on wealth, the flags it sets, and any
   * recurring payment it starts. Shared by Round (real play) and Counterfactual ("what if").
   */
  applyTo(before: PlayerState, turn: number, totalTurns: number): PlayerState {
    const result = this.effect.resolve({ wealth: before.wealth, turn, totalTurns });
    let next = before.withWealthChange(result.immediateChange).withFlags(this.setsFlags);
    if (result.ongoing) {
      next = next.withOngoingEffect({ cardId: this.id, ...result.ongoing });
    }
    return next;
  }

  private static flagsMatch(conditions: FlagMap, player: PlayerState): boolean {
    return (Object.entries(conditions) as [FlagName, boolean][]).every(
      ([name, expected]) => player.hasFlag(name) === expected,
    );
  }
}
