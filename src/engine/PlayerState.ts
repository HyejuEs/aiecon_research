import type { FlagMap, FlagName, OngoingEffect } from './types';

/**
 * Immutable snapshot of one player's situation: wealth, life-status flags and recurring payments.
 *
 * Every "change" method returns a NEW PlayerState. Immutability makes undo trivial
 * (the Round just keeps the previous snapshot) and keeps state changes easy to reason about.
 */
export class PlayerState {
  private constructor(
    readonly wealth: number,
    readonly startingWealth: number,
    readonly flags: Readonly<FlagMap>,
    readonly ongoingEffects: readonly OngoingEffect[],
  ) {}

  /** Creates the initial state for a round. */
  static create(startingWealth: number, initialFlags: FlagMap = {}): PlayerState {
    return new PlayerState(startingWealth, startingWealth, initialFlags, []);
  }

  hasFlag(name: FlagName): boolean {
    return this.flags[name] === true;
  }

  withWealthChange(delta: number): PlayerState {
    return new PlayerState(this.wealth + delta, this.startingWealth, this.flags, this.ongoingEffects);
  }

  withFlags(update: FlagMap): PlayerState {
    return new PlayerState(
      this.wealth,
      this.startingWealth,
      { ...this.flags, ...update },
      this.ongoingEffects,
    );
  }

  withOngoingEffect(effect: OngoingEffect): PlayerState {
    return new PlayerState(this.wealth, this.startingWealth, this.flags, [
      ...this.ongoingEffects,
      effect,
    ]);
  }

  /**
   * Pays every recurring effect once and counts it down.
   * Called at the start of each turn, before the new card is applied.
   * Returns the new state and the total money paid (positive or negative).
   */
  applyOngoingEffects(): { state: PlayerState; change: number } {
    let change = 0;
    const remaining: OngoingEffect[] = [];
    for (const effect of this.ongoingEffects) {
      change += effect.amountPerTurn;
      if (effect.remainingTurns > 1) {
        remaining.push({ ...effect, remainingTurns: effect.remainingTurns - 1 });
      }
    }
    return {
      state: new PlayerState(this.wealth + change, this.startingWealth, this.flags, remaining),
      change,
    };
  }
}
