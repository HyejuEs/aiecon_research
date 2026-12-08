import type { CategoryId } from '../../engine/types';

/** Shared geometry so the line chart and the bars under it line up turn by turn. */
export const CHART_WIDTH = 560;
export const CHART_MARGIN = { top: 28, right: 24, bottom: 32, left: 56 };

/** x position of point `index` when the axis has `totalSteps` turns (index 0 is the start). */
export function xAtStep(index: number, totalSteps: number): number {
  const plotWidth = CHART_WIDTH - CHART_MARGIN.left - CHART_MARGIN.right;
  return CHART_MARGIN.left + (index / Math.max(1, totalSteps)) * plotWidth;
}

/** What the chart needs to know about one played turn. */
export interface ChartStep {
  category: CategoryId;
  text: string;
  change: number;
  /** Money that earlier round-wide cards paid out this turn (included in `change`). */
  ongoing?: number;
  /** True when this turn's card started a round-wide effect. */
  startsOngoing?: boolean;
}
