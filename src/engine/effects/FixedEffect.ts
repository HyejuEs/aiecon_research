import { formatSignedMoney } from '../../shared/format';
import { CardEffect, type EffectContext, type EffectResult } from './CardEffect';

/** Adds or subtracts a fixed amount once, e.g. "+$15,000". */
export class FixedEffect extends CardEffect {
  constructor(private readonly amount: number) {
    super();
  }

  resolve(_context: EffectContext): EffectResult {
    return { immediateChange: this.amount, ongoing: null };
  }

  describe(): string {
    return formatSignedMoney(this.amount);
  }

  override get isSimple(): boolean {
    return true;
  }
}
