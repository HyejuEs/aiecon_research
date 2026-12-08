import { CardEffect, type EffectContext, type EffectResult } from './CardEffect';

/**
 * Multiplies wealth, e.g. a promotion with a 20% raise is factor 1.2.
 * Rule from the Week 1 design: a multiplier only applies to positive wealth.
 */
export class MultiplierEffect extends CardEffect {
  constructor(private readonly factor: number) {
    super();
  }

  resolve(context: EffectContext): EffectResult {
    const change = context.wealth > 0 ? Math.round(context.wealth * (this.factor - 1)) : 0;
    return { immediateChange: change, ongoing: null };
  }

  describe(): string {
    return `×${this.factor}`;
  }
}
