import type { CardEffectData } from '../types';
import { CardEffect } from './CardEffect';
import { FixedEffect } from './FixedEffect';
import { HalveEffect } from './HalveEffect';
import { MultiplierEffect } from './MultiplierEffect';
import { MultiStageEffect } from './MultiStageEffect';
import { RecurringEffect } from './RecurringEffect';

/** Factory: turns the JSON description of an effect into the matching CardEffect object. */
export class EffectFactory {
  static create(data: CardEffectData): CardEffect {
    switch (data.type) {
      case 'fixed':
        return new FixedEffect(data.amount);
      case 'multiplier':
        return new MultiplierEffect(data.factor);
      case 'halve':
        return new HalveEffect();
      case 'recurring':
        return new RecurringEffect(data.amount);
      case 'multiStage':
        return new MultiStageEffect(data.initialAmount, data.followUpAmount);
    }
  }
}
