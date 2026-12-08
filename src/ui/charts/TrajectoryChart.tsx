import type { ReactNode } from 'react';
import type { TrajectoryLine } from '../../engine/Game';
import { formatAxisMoney } from '../../shared/format';
import { ChartScale } from './ChartScale';

interface TrajectoryChartProps {
  lines: readonly TrajectoryLine[];
  /** Number of turns on the x axis. */
  totalSteps: number;
  height?: number;
  /** Pass the same scale to two charts so their heights can be compared (Round 1 vs Round 2). */
  scale?: ChartScale;
}

type Shape = 'circle' | 'square' | 'diamond' | 'triangle';

/**
 * Every student's line looks the same (solid, round dots); only the color differs. The viewer's own
 * line ("You") is always the thick red one.
 */
const STYLES: { shape: Shape; open: boolean; dash: string }[] = [{ shape: 'circle', open: false, dash: '' }];
const SELF_STYLE = { shape: 'circle' as Shape, open: false, dash: '' };

const WIDTH = 560;
const MARGIN = { top: 16, right: 104, bottom: 32, left: 56 };
const LABEL_GAP = 14;

/** Colors live in tokens.css as --series-1 ... --series-9. */
const seriesColor = (index: number) => `var(--series-${(index % 9) + 1})`;

export interface StyledLine {
  line: TrajectoryLine;
  color: string;
  style: (typeof STYLES)[number];
}

/** Pairs every line with its color and marker. Others are styled in order; "You" stands out. */
export function styleLines(lines: readonly TrajectoryLine[]): StyledLine[] {
  let next = 0;
  return lines.map((line) => {
    if (line.self) return { line, color: 'var(--color-brand-red)', style: SELF_STYLE };
    const index = next;
    next += 1;
    return { line, color: seriesColor(index), style: STYLES[index % STYLES.length] };
  });
}

function marker(shape: Shape, open: boolean, x: number, y: number, color: string, size = 5): ReactNode {
  const paint = open
    ? { fill: 'var(--color-surface)', stroke: color, strokeWidth: 2 }
    : { fill: color, stroke: 'var(--color-surface)', strokeWidth: 1.5 };
  switch (shape) {
    case 'circle':
      return <circle cx={x} cy={y} r={size} {...paint} />;
    case 'square':
      return <rect x={x - size} y={y - size} width={size * 2} height={size * 2} {...paint} />;
    case 'diamond':
      return <polygon points={`${x},${y - size - 1} ${x + size + 1},${y} ${x},${y + size + 1} ${x - size - 1},${y}`} {...paint} />;
    case 'triangle':
      return <polygon points={`${x},${y - size - 1} ${x + size + 1},${y + size} ${x - size - 1},${y + size}`} {...paint} />;
  }
}

/** Legend entry: a short sample of the line and its marker. */
export function LineSwatch({ styled }: { styled: StyledLine }) {
  return (
    <svg className="trajectory-legend__swatch" viewBox="0 0 34 14" aria-hidden="true">
      <line x1="1" x2="33" y1="7" y2="7" stroke={styled.color} strokeWidth={styled.line.self ? 4 : 2.5} strokeDasharray={styled.style.dash} />
      {marker(styled.style.shape, styled.style.open, 17, 7, styled.color, 4)}
    </svg>
  );
}

/** Label at the end of a line: the viewer's own line says "You", others show the start of their name. */
const shortLabel = (line: TrajectoryLine): string => (line.self ? 'You' : line.label.slice(0, 9));

/** Moves labels apart so end-of-line values never overlap (they would pile up when students tie). */
function spreadLabels(wanted: number[], minY: number, maxY: number): number[] {
  const order = wanted.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < order.length; i += 1) order[i].y = Math.max(order[i].y, order[i - 1].y + LABEL_GAP);
  const overflow = order.length > 0 ? order[order.length - 1].y - maxY : 0;
  if (overflow > 0) {
    order[order.length - 1].y = maxY;
    for (let i = order.length - 2; i >= 0; i -= 1) order[i].y = Math.min(order[i].y, order[i + 1].y - LABEL_GAP);
  }
  const result = new Array<number>(wanted.length);
  order.forEach((item) => {
    result[item.index] = Math.max(item.y, minY);
  });
  return result;
}

/**
 * One line per student, drawn on shared axes. A dotted line marks $0; each line ends with a label
 * and the student's latest amount.
 */
export function TrajectoryChart({ lines, totalSteps, height = 320, scale: sharedScale }: TrajectoryChartProps) {
  const styled = styleLines(lines);
  const scale = sharedScale ?? ChartScale.fromValues([0, ...lines.flatMap((line) => line.values)]);
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const xAt = (index: number) => MARGIN.left + (index / Math.max(1, totalSteps)) * plotWidth;
  const yAt = (value: number) => scale.toY(value, MARGIN.top, plotHeight);

  const ends = styled.map(({ line }) => line.values[line.values.length - 1] ?? 0);
  const labelY = spreadLabels(ends.map((value) => yAt(value) + 4), MARGIN.top + 4, height - MARGIN.bottom);

  return (
    <div className="trajectory">
      <ul className="trajectory-legend">
        {styled.map((item) => (
          <li key={item.line.label}>
            <LineSwatch styled={item} />
            {item.line.label}
          </li>
        ))}
      </ul>
      <svg className="wealth-chart" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Every student's wealth after each turn">
        {scale.ticks().map((tick) => (
          <g key={tick}>
            {tick !== 0 && <line className="wealth-chart__grid" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={yAt(tick)} y2={yAt(tick)} />}
            <text className="wealth-chart__label" x={MARGIN.left - 8} y={yAt(tick) + 4} textAnchor="end">
              {formatAxisMoney(tick)}
            </text>
          </g>
        ))}
        <line className="trajectory__zero" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={yAt(0)} y2={yAt(0)} />
        {Array.from({ length: totalSteps + 1 }, (_, index) => (
          <text key={index} className="wealth-chart__label" x={xAt(index)} y={height - 8} textAnchor="middle">
            {index === 0 ? 'Start' : `Turn ${index}`}
          </text>
        ))}
        {styled.map(({ line, color, style }) => (
          <g key={line.label}>
            <polyline
              fill="none"
              stroke={color}
              strokeWidth={line.self ? 4 : 2.5}
              strokeLinejoin="round"
              strokeDasharray={style.dash}
              points={line.values.map((value, index) => `${xAt(index)},${yAt(value)}`).join(' ')}
            />
            {line.values.map((value, index) => (
              <g key={index}>
                {marker(style.shape, style.open, xAt(index), yAt(value), color)}
                <title>{`${line.label}: ${index === 0 ? 'start' : `turn ${index}`} ${formatAxisMoney(value)}`}</title>
              </g>
            ))}
          </g>
        ))}
        {styled.map(({ line }, index) => (
          <text key={line.label} className="trajectory__end" x={xAt(line.values.length - 1) + 12} y={labelY[index]}>
            <tspan className="trajectory__end-name">{shortLabel(line)}</tspan>
            <tspan dx="5">{formatAxisMoney(ends[index])}</tspan>
          </text>
        ))}
      </svg>
    </div>
  );
}
