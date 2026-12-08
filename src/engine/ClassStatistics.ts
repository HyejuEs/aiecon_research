/**
 * Class-level numbers for a set of trajectories (one trajectory per student).
 * During a live class some students are further along than others, so trajectories may differ in
 * length: per-turn numbers use the students who reached that turn, and final numbers use only the
 * students who finished (trajectory length >= `completeLength`).
 * Definitions follow the Week 1 design:
 *  - class distribution = mean, median, min, max at each turn
 *  - gap = mean of the top 25% minus mean of the bottom 25% (by final wealth)
 */
export class ClassStatistics {
  private readonly completeLength: number;

  constructor(
    private readonly trajectories: readonly (readonly number[])[],
    completeLength?: number,
  ) {
    if (trajectories.length === 0) {
      throw new Error('ClassStatistics needs at least one trajectory.');
    }
    this.completeLength = completeLength ?? Math.max(...trajectories.map((t) => t.length));
  }

  get studentCount(): number {
    return this.trajectories.length;
  }

  /** Students who finished the round. */
  get finishedCount(): number {
    return this.finishedTrajectories().length;
  }

  meanByTurn(): number[] {
    return this.mapTurns((values) => values.reduce((sum, v) => sum + v, 0) / values.length);
  }

  medianByTurn(): number[] {
    return this.mapTurns((values) => ClassStatistics.median(values));
  }

  minByTurn(): number[] {
    return this.mapTurns((values) => Math.min(...values));
  }

  maxByTurn(): number[] {
    return this.mapTurns((values) => Math.max(...values));
  }

  /** Final wealth of every student who finished (used for the dot plot). */
  finalValues(): number[] {
    return this.finishedTrajectories().map((trajectory) => trajectory[this.completeLength - 1]);
  }

  finalMean(): number {
    const values = this.finalValues();
    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  finalMedian(): number {
    const values = this.finalValues();
    return values.length === 0 ? 0 : ClassStatistics.median(values);
  }

  /** Mean of the top quarter minus mean of the bottom quarter of final wealth. */
  gap(): number {
    const sorted = [...this.finalValues()].sort((a, b) => a - b);
    if (sorted.length === 0) return 0;
    const quarter = Math.max(1, Math.floor(sorted.length / 4));
    const bottom = sorted.slice(0, quarter);
    const top = sorted.slice(sorted.length - quarter);
    const average = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
    return average(top) - average(bottom);
  }

  /** Share of finished students whose final wealth is below `value` (0 to 100). */
  percentileOf(value: number): number {
    const values = this.finalValues();
    if (values.length === 0) return 0;
    return Math.round((values.filter((v) => v < value).length / values.length) * 100);
  }

  private mapTurns(reducer: (valuesAtTurn: number[]) => number): number[] {
    const result: number[] = [];
    for (let turn = 0; turn < this.completeLength; turn += 1) {
      const values = this.trajectories.filter((t) => t.length > turn).map((t) => t[turn]);
      if (values.length === 0) break;
      result.push(reducer(values));
    }
    return result;
  }

  private finishedTrajectories(): (readonly number[])[] {
    return this.trajectories.filter((trajectory) => trajectory.length >= this.completeLength);
  }

  private static median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  }
}
