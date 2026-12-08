import { CardEffect, type EffectContext, type EffectResult } from './CardEffect';

/**
 * Splits wealth in half, e.g. "You divorce and split your assets".
 *
 * ASSUMPTION: the source card says "+2", which we read as "÷2".
 * OPEN QUESTION: negative wealth (debt) is left unchanged here. Confirm the intended rule.
 */
export class HalveEffect extends CardEffect {
  resolve(context: EffectContext): EffectResult {
    const change = context.wealth > 0 ? -Math.round(context.wealth / 2) : 0;
    return { immediateChange: change, ongoing: null };
  }

  describe(): string {
    return '÷2';
  }
}
