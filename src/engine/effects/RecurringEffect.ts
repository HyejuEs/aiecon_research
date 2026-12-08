import { formatSignedMoney } from '../../shared/format';
import { MultiStageEffect } from './MultiStageEffect';

/**
 * The same amount now and on every following turn, e.g. "+$10,000 per round".
 * This is a MultiStageEffect whose first and later amounts are equal (inheritance reuses the logic).
 *
 * ASSUMPTION: "per round" on the source cards means "per turn".
 */
export class RecurringEffect extends MultiStageEffect {
  constructor(amount: number) {
    super(amount, amount);
  }

  override describe(): string {
    return `${formatSignedMoney(this.initialAmount)} per turn`;
  }
}
