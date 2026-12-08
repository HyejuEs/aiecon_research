/**
 * Maps money values to vertical pixel positions and picks nice axis ticks.
 * One ChartScale can be shared by several charts so they use identical axes
 * (the Round 1 vs Round 2 comparison relies on this).
 */
export class ChartScale {
  readonly min: number;
  readonly max: number;
  readonly step: number;

  private constructor(min: number, max: number, step: number) {
    this.min = min;
    this.max = max;
    this.step = step;
  }

  /** Builds a scale that fits every given value, rounded outward to a clean step. */
  static fromValues(values: readonly number[]): ChartScale {
    const lowest = Math.min(0, ...values);
    const highest = Math.max(0, ...values);
    const span = highest - lowest;
    const step = span > 80_000 ? 20_000 : 10_000;
    return new ChartScale(Math.floor(lowest / step) * step, Math.ceil(highest / step) * step, step);
  }

  /** Axis tick values from min to max. */
  ticks(): number[] {
    const result: number[] = [];
    for (let value = this.min; value <= this.max; value += this.step) result.push(value);
    return result;
  }

  /** Converts a money value to a y pixel (top = max). */
  toY(value: number, top: number, height: number): number {
    return top + height - ((value - this.min) / (this.max - this.min)) * height;
  }
}
