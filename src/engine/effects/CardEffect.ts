/**
 * Strategy pattern: every card effect type is its own class with the same interface.
 * To add a new effect type, add a subclass and register it in EffectFactory. Nothing else changes.
 */

/** Information an effect needs to compute its result. */
export interface EffectContext {
  /** Wealth at the moment the card is applied (after recurring payments). */
  wealth: number;
  /** Current turn, starting at 1. */
  turn: number;
  totalTurns: number;
}

/** What an effect produces. */
export interface EffectResult {
  /** Money added right now (can be negative). */
  immediateChange: number;
  /** Optional recurring payment for the following turns. */
  ongoing: { amountPerTurn: number; remainingTurns: number } | null;
}

export abstract class CardEffect {
  /** Computes the result for the given context. Must not mutate anything. */
  abstract resolve(context: EffectContext): EffectResult;

  /** Short human-readable description, e.g. "×1.2". */
  abstract describe(): string;

  /** True for plain fixed amounts. The UI uses this to decide whether to show the extra effect label. */
  get isSimple(): boolean {
    return false;
  }
}
