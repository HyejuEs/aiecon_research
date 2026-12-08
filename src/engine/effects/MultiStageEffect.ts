import { formatSignedMoney } from '../../shared/format';
import { CardEffect, type EffectContext, type EffectResult } from './CardEffect';

/**
 * An immediate amount followed by a different recurring amount on each remaining turn.
 * Example: graduate school costs -$30,000 now and -$10,000 on each following turn.
 *
 * ASSUMPTION: "each round next" on the source card means "each following turn of this round".
 */
export class MultiStageEffect extends CardEffect {
  constructor(
    protected readonly initialAmount: number,
    protected readonly followUpAmount: number,
  ) {
    super();
  }

  resolve(context: EffectContext): EffectResult {
    const remainingTurns = context.totalTurns - context.turn;
    return {
      immediateChange: this.initialAmount,
      ongoing:
        remainingTurns > 0 ? { amountPerTurn: this.followUpAmount, remainingTurns } : null,
    };
  }

  describe(): string {
    return `${formatSignedMoney(this.initialAmount)} now, ${formatSignedMoney(this.followUpAmount)} per turn after`;
  }
}
