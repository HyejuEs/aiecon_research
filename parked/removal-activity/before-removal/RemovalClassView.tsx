import { ClassStatistics } from '../../engine/ClassStatistics';
import type { Lens, CategoryId } from '../../engine/types';
import type { RemovalChoice } from '../../shared/api';
import { formatAxisMoney, formatMoney, formatSignedMoney } from '../../shared/format';
import { ChartScale } from '../charts/ChartScale';
import { CATEGORY_LABELS, CATEGORY_ORDER, LENS_LABELS } from '../viewmodels/categoryLabels';
import { Panel } from './Panel';
import { StatTile } from './StatTile';

export interface RemovalEntry {
  label: string;
  self: boolean;
  choice: RemovalChoice;
}

interface RemovalClassViewProps {
  entries: readonly RemovalEntry[];
}

const last = (values: readonly number[]) => values[values.length - 1];
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Horizontal count bars (lens or category), with the viewer's own pick marked. */
function CountBars<T extends string>({
  title,
  rows,
  labelOf,
  total,
}: {
  title: string;
  rows: { key: T; count: number; mine: boolean }[];
  labelOf: (key: T) => string;
  total: number;
}) {
  return (
    <div className="count-bars">
      <h3 className="text-heading">{title}</h3>
      {rows.map((row) => (
        <div key={row.key} className="count-bars__row" data-category={row.key}>
          <span className="count-bars__label">{labelOf(row.key)}{row.mine && ' (you)'}</span>
          <span className="count-bars__track">
            <span className="count-bars__fill" style={{ width: `${pct(row.count, total)}%` }} />
          </span>
          <span className="count-bars__value">{row.count} · {pct(row.count, total)}%</span>
        </div>
      ))}
    </div>
  );
}

/** Before → after dots for every student, so the whole class's gains and the gaps that remain are visible. */
function Dumbbell({ entries, medianBefore }: { entries: readonly RemovalEntry[]; medianBefore: number }) {
  const rows = [...entries].sort((a, b) => last(b.choice.trajectoryBefore) - last(a.choice.trajectoryBefore));
  const scale = ChartScale.fromValues([
    0,
    medianBefore,
    ...rows.flatMap((row) => [last(row.choice.trajectoryBefore), last(row.choice.trajectoryAfter)]),
  ]);
  const left = 112;
  const right = 24;
  const width = 560;
  const rowHeight = 24;
  const top = 26;
  const height = top + rows.length * rowHeight + 28;
  const xAt = (value: number) => left + ((value - scale.min) / (scale.max - scale.min)) * (width - left - right);

  return (
    <svg className="wealth-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Final wealth of each student before and after removing one card">
      {scale.ticks().map((tick) => (
        <g key={tick}>
          <line className={tick === 0 ? 'wealth-chart__grid wealth-chart__grid--zero' : 'wealth-chart__grid'} x1={xAt(tick)} x2={xAt(tick)} y1={top - 6} y2={height - 24} />
          <text className="wealth-chart__label" x={xAt(tick)} y={height - 8} textAnchor="middle">{formatAxisMoney(tick)}</text>
        </g>
      ))}
      <line className="dumbbell__median" x1={xAt(medianBefore)} x2={xAt(medianBefore)} y1={top - 6} y2={height - 24} />
      <text className="wealth-chart__label" x={xAt(medianBefore)} y={top - 10} textAnchor="middle">class median (real)</text>
      {rows.map((row, index) => {
        const y = top + index * rowHeight + rowHeight / 2;
        const before = last(row.choice.trajectoryBefore);
        const after = last(row.choice.trajectoryAfter);
        return (
          <g key={row.label}>
            <text className={row.self ? 'lbl dumbbell__name dumbbell__name--you' : 'lbl dumbbell__name'} x={8} y={y + 4}>{row.label.slice(0, 14)}</text>
            <line className={after >= before ? 'dumbbell__link dumbbell__link--up' : 'dumbbell__link dumbbell__link--down'} x1={xAt(before)} x2={xAt(after)} y1={y} y2={y} />
            <circle className="dumbbell__before" cx={xAt(before)} cy={y} r={5.5}>
              <title>{`${row.label}: real ${formatMoney(before)}`}</title>
            </circle>
            <circle className="dumbbell__after" cx={xAt(after)} cy={y} r={5.5}>
              <title>{`${row.label}: without "${row.choice.cardText}" ${formatMoney(after)} (${formatSignedMoney(after - before)})`}</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Class view of the "remove one card" activity: what people chose to remove, how much it would have
 * changed them, and how far the class still is from even after everyone removes their worst luck.
 */
export function RemovalClassView({ entries }: RemovalClassViewProps) {
  if (entries.length === 0) return null;
  const n = entries.length;
  const before = new ClassStatistics(entries.map((entry) => entry.choice.trajectoryBefore));
  const after = new ClassStatistics(entries.map((entry) => entry.choice.trajectoryAfter));
  const medianBefore = before.finalMedian();
  const stillBelow = entries.filter((entry) => last(entry.choice.trajectoryAfter) < medianBefore).length;

  const lensCount = (lens: Lens) => entries.filter((entry) => entry.choice.lens === lens);
  const categoryCount = (category: CategoryId) => entries.filter((entry) => entry.choice.category === category);
  const you = entries.find((entry) => entry.self);
  const mineLens = you?.choice.lens;
  const mineCategory = you?.choice.category;

  const chained = entries.filter((entry) => entry.choice.droppedTexts.length > 0);
  const cardTally = new Map<string, number>();
  entries.forEach((entry) => cardTally.set(entry.choice.cardText, (cardTally.get(entry.choice.cardText) ?? 0) + 1));
  const topCards = [...cardTally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const reasons = entries.filter((entry) => entry.choice.note).slice(0, 8);
  const biggestWinner = [...entries].sort(
    (a, b) => last(b.choice.trajectoryAfter) - last(b.choice.trajectoryBefore) - (last(a.choice.trajectoryAfter) - last(a.choice.trajectoryBefore)),
  )[0];

  const disruptionShare = pct(lensCount('disruption').length, n);
  const topCategory = CATEGORY_ORDER.map((category) => ({ category, count: categoryCount(category).length })).sort((a, b) => b.count - a.count)[0];

  // Discussion prompts are built from the class's own numbers, so they point at what actually happened.
  const prompts = [
    `${disruptionShare}% of the class removed a Disruption card. Is that the card that hurt the most, or the one that felt the most unfair? Are those the same thing?`,
    stillBelow > 0
      ? `Even after removing one card, ${stillBelow} of ${n} students still finish below the real class median (${formatMoney(medianBefore)}). What explains the gap that one card cannot?`
      : `After removing one card, nobody finishes below the real class median (${formatMoney(medianBefore)}). What would it take for that to be true without a "do-over"?`,
    `The gap between the top and bottom 25% moves from ${formatMoney(before.gap())} to ${formatMoney(after.gap())}. Does removing bad luck make the class more equal or less?`,
    chained.length > 0
      ? `${chained.length} of ${n} removals also erased later cards that depended on them (for example "${chained[0].choice.droppedTexts[0]}"). Which real-life events depend on each other this way?`
      : `${CATEGORY_LABELS[topCategory.category]} cards were removed most often (${topCategory.count} of ${n}). What does that say about where people feel exposed?`,
  ];

  return (
    <div className="stack">
      <div className="stat-row">
        <StatTile label="Answers" value={`${n}`} />
        {you ? (
          <StatTile label="Your final" value={`${formatAxisMoney(last(you.choice.trajectoryBefore))} → ${formatAxisMoney(last(you.choice.trajectoryAfter))}`} />
        ) : (
          <StatTile label="Class median final" value={`${formatAxisMoney(medianBefore)} → ${formatAxisMoney(after.finalMedian())}`} />
        )}
        <StatTile label="Top vs bottom gap" value={`${formatAxisMoney(before.gap())} → ${formatAxisMoney(after.gap())}`} tone="negative" />
        <StatTile label="Still below class median" value={`${stillBelow} of ${n}`} />
      </div>

      <Panel title="Before and after, student by student">
        <Dumbbell entries={entries} medianBefore={medianBefore} />
        <ul className="chart-legend">
          <li><span className="dumbbell__swatch dumbbell__swatch--before" />Real final wealth</li>
          <li><span className="dumbbell__swatch dumbbell__swatch--after" />Final wealth without the removed card</li>
        </ul>
        {biggestWinner && (
          <p className="text-caption text-muted">
            Biggest change: {biggestWinner.label}, {formatSignedMoney(last(biggestWinner.choice.trajectoryAfter) - last(biggestWinner.choice.trajectoryBefore))} by removing “{biggestWinner.choice.cardText}”.
          </p>
        )}
      </Panel>

      <div className="results-grid">
        <Panel title="What the class chose to remove">
          <CountBars
            title="By kind of card"
            total={n}
            labelOf={(lens: Lens) => LENS_LABELS[lens]}
            rows={(['disruption', 'opportunity', 'support'] as Lens[]).map((key) => ({ key, count: lensCount(key).length, mine: mineLens === key }))}
          />
          <CountBars
            title="By area of life"
            total={n}
            labelOf={(category: CategoryId) => CATEGORY_LABELS[category]}
            rows={CATEGORY_ORDER.map((key) => ({ key, count: categoryCount(key).length, mine: mineCategory === key }))}
          />
        </Panel>
        <Panel title="Most removed cards">
          <ol className="reflection__questions">
            {topCards.map(([text, count]) => (
              <li key={text}>{text} <span className="text-muted">× {count}</span></li>
            ))}
          </ol>
          {reasons.length > 0 && (
            <>
              <h3 className="text-heading">Reasons students gave</h3>
              <ul className="reason-list">
                {reasons.map((entry) => (
                  <li key={entry.label} className="reason-list__item">
                    <span className="reason-list__card">Removed: {entry.choice.cardText}</span>
                    <span>“{entry.choice.note}”</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>

      <Panel title="Discuss">
        <ol className="reflection__questions">
          {prompts.map((prompt) => (
            <li key={prompt}>{prompt}</li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
