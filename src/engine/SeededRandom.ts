/**
 * Small deterministic random number generator (mulberry32).
 *
 * Why seeded? The game's message is that luck and structure shape outcomes. A seed keeps the luck
 * real while making every draw reproducible, so Round 1 and Round 2 can be compared fairly and any
 * run can be replayed later (for example for "what if" questions).
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    // Force the seed into an unsigned 32-bit integer.
    this.state = seed >>> 0;
  }

  /** Returns a float in [0, 1). */
  nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number {
    return Math.floor(this.nextFloat() * maxExclusive);
  }

  /** Picks one item uniformly. Throws on an empty list so bugs surface early. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRandom.pick() needs at least one item.');
    }
    return items[this.nextInt(items.length)];
  }
}
