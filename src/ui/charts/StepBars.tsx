import { formatSignedMoney } from '../../shared/format';
import { CATEGORY_LABELS } from '../viewmodels/categoryLabels';
import { CHART_MARGIN, CHART_WIDTH, type ChartStep } from './chartLayout';

interface StepBarsProps {
  steps: readonly ChartStep[];
  totalSteps: number;
  height?: number;
  /** Right margin of the chart above, so the bars line up with its dots. */
  rightMargin?: number;
}

/** "What changed each turn": one bar per turn, aligned under the dots of the wealth chart. */
export function StepBars({ steps, totalSteps, height = 130, rightMargin = CHART_MARGIN.right }: StepBarsProps) {
  const middle = 52;
  const maxChange = Math.max(10_000, ...steps.map((step) => Math.abs(step.change)));
  const scale = (middle - 16) / maxChange;
  const plotWidth = CHART_WIDTH - CHART_MARGIN.left - rightMargin;
  const xAt = (index: number) => CHART_MARGIN.left + (index / Math.max(1, totalSteps)) * plotWidth;
  const barWidth = Math.min(44, plotWidth / (totalSteps + 1) - 12);

  return (
    <svg className="step-bars" viewBox={`0 0 ${CHART_WIDTH} ${height}`} role="img" aria-label="Change in wealth for each turn">
      <line
        className="wealth-chart__grid wealth-chart__grid--zero"
        x1={CHART_MARGIN.left}
        x2={CHART_WIDTH - rightMargin}
        y1={middle}
        y2={middle}
      />
      <text className="wealth-chart__label" x={CHART_MARGIN.left - 8} y={middle + 4} textAnchor="end">
        Δ
      </text>
      {Array.from({ length: totalSteps }, (_, index) => {
        const turn = index + 1;
        const step = steps[index];
        const x = xAt(turn);
        if (!step) {
          return (
            <text key={turn} className="wealth-chart__label wealth-chart__label--future" x={x} y={height - 8} textAnchor="middle">
              T{turn}
            </text>
          );
        }
        const size = Math.max(3, Math.abs(step.change) * scale);
        const up = step.change >= 0;
        return (
          <g key={turn} className="step-bars__bar">
            <rect
              className={up ? 'step-bars__rect step-bars__rect--up' : 'step-bars__rect step-bars__rect--down'}
              x={x - barWidth / 2}
              y={up ? middle - size : middle}
              width={barWidth}
              height={size}
              rx={4}
            >
              <title>{`${step.text} (${formatSignedMoney(step.change)})`}</title>
            </rect>
            <text className="wealth-chart__delta" x={x} y={up ? middle - size - 5 : middle + size + 13} textAnchor="middle">
              {formatSignedMoney(step.change)}
            </text>
            {(step.ongoing || step.startsOngoing) && (
              <text className="step-bars__ongoing" x={x} y={height - 24} textAnchor="middle">
                {step.ongoing ? `↻ ${formatSignedMoney(step.ongoing)}` : ''}{step.ongoing && step.startsOngoing ? ' · ' : ''}{step.startsOngoing ? '★ new' : ''}
              </text>
            )}
            <circle className="wealth-chart__dot" data-category={step.category} cx={x - 24} cy={height - 12} r={5} />
            <text className="wealth-chart__label" x={x - 16} y={height - 8}>
              {CATEGORY_LABELS[step.category]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
