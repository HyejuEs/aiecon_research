import { formatAxisMoney, formatSignedMoney } from '../../shared/format';
import { ChartScale } from './ChartScale';

interface CounterfactualChartProps {
  /** What really happened: [start, T1, ...]. */
  before: readonly number[];
  /** What would have happened without the removed card. */
  after: readonly number[];
  /** The turn whose card was removed (marked on the chart). */
  removedTurn: number;
  height?: number;
}

const WIDTH = 560;
const MARGIN = { top: 20, right: 118, bottom: 32, left: 56 };

/**
 * Two paths on the same axes: the real one (solid red) and the one without the removed card
 * (dashed green). The area between them is shaded, so the size of the card's effect is something
 * you see before you read it.
 */
export function CounterfactualChart({ before, after, removedTurn, height = 300 }: CounterfactualChartProps) {
  const scale = ChartScale.fromValues([0, ...before, ...after]);
  const steps = before.length - 1;
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const xAt = (index: number) => MARGIN.left + (index / Math.max(1, steps)) * plotWidth;
  const yAt = (value: number) => scale.toY(value, MARGIN.top, plotHeight);
  const points = (values: readonly number[]) => values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(' ');

  const gapPolygon = [
    ...before.map((v, i) => `${xAt(i)},${yAt(v)}`),
    ...after.map((v, i) => `${xAt(i)},${yAt(v)}`).reverse(),
  ].join(' ');
  const lastBefore = before[before.length - 1];
  const lastAfter = after[after.length - 1];
  const better = lastAfter >= lastBefore;
  // Keep the two end labels apart when the paths finish close together.
  const yBefore = yAt(lastBefore);
  const yAfter = yAt(lastAfter);
  const tooClose = Math.abs(yBefore - yAfter) < 30;
  const labelBefore = tooClose ? (yBefore >= yAfter ? yBefore + 14 : yBefore - 6) : yBefore;
  const labelAfter = tooClose ? (yBefore >= yAfter ? yAfter - 14 : yAfter + 14) : yAfter;

  return (
    <svg className="wealth-chart" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Your real path compared with the path without the removed card">
      {scale.ticks().map((tick) => (
        <g key={tick}>
          <line
            className={tick === 0 ? 'wealth-chart__grid wealth-chart__grid--zero' : 'wealth-chart__grid'}
            x1={MARGIN.left}
            x2={WIDTH - MARGIN.right}
            y1={yAt(tick)}
            y2={yAt(tick)}
          />
          <text className="wealth-chart__label" x={MARGIN.left - 8} y={yAt(tick) + 4} textAnchor="end">
            {formatAxisMoney(tick)}
          </text>
        </g>
      ))}
      {before.map((_, index) => (
        <text key={index} className="wealth-chart__label" x={xAt(index)} y={height - 8} textAnchor="middle">
          {index === 0 ? 'Start' : `T${index}`}
        </text>
      ))}
      {removedTurn > 0 && (
        <g>
          <line className="counterfactual__removed" x1={xAt(removedTurn)} x2={xAt(removedTurn)} y1={MARGIN.top} y2={height - MARGIN.bottom} />
          <text className="wealth-chart__label" x={xAt(removedTurn)} y={MARGIN.top - 6} textAnchor="middle">
            removed
          </text>
        </g>
      )}
      <polygon className={better ? 'counterfactual__gap counterfactual__gap--better' : 'counterfactual__gap counterfactual__gap--worse'} points={gapPolygon} />
      <polyline className="counterfactual__after" points={points(after)} />
      <polyline className="wealth-chart__you" points={points(before)} />
      {before.map((value, index) => (
        <circle key={`b${index}`} className="wealth-chart__dot" cx={xAt(index)} cy={yAt(value)} r={5} />
      ))}
      {after.map((value, index) => (
        <circle key={`a${index}`} className="counterfactual__dot" cx={xAt(index)} cy={yAt(value)} r={4} />
      ))}
      <text className="counterfactual__label" x={xAt(steps) + 12} y={labelBefore + 4}>
        <tspan className="counterfactual__label-name">Real</tspan>
        <tspan dx="5">{formatAxisMoney(lastBefore)}</tspan>
      </text>
      <text className="counterfactual__label counterfactual__label--after" x={xAt(steps) + 12} y={labelAfter + 4}>
        <tspan className="counterfactual__label-name">Without</tspan>
        <tspan dx="5">{formatAxisMoney(lastAfter)}</tspan>
      </text>
      <title>{`Difference at the end: ${formatSignedMoney(lastAfter - lastBefore)}`}</title>
    </svg>
  );
}
