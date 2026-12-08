import { useState } from 'react';
import type { TrajectoryLine } from '../../engine/Game';
import type { ChartScale } from '../charts/ChartScale';
import { TrajectoryChart } from '../charts/TrajectoryChart';
import { RankingTable } from '../charts/RankingTable';
import { Panel } from './Panel';
import { StatTile } from './StatTile';

/** Classes smaller than this get one line per student; bigger classes get a ranking table. */
export const CHART_MAX_STUDENTS = 10;

interface ClassTrajectoriesProps {
  /** e.g. "Same start" or "Unequal start". */
  title: string;
  lines: readonly TrajectoryLine[];
  totalSteps: number;
  /** Show only students who finished (results screens) or everyone with progress (live dashboard). */
  onlyFinished?: boolean;
  /** Share one scale between two panels so their heights can be compared. */
  scale?: ChartScale;
  /** Students: offer a "My group / Whole class" switch (starts on the student's own group). */
  groupScope?: boolean;
  /** Class-level numbers shown under the chart (for example the median and the top/bottom gap). */
  stats?: { label: string; value: string; tone?: 'default' | 'positive' | 'negative' }[];
}

/**
 * Everyone's wealth after each turn. Under 10 students it is a line chart with a legend and
 * end-of-line values; from 10 up it is a ranking table, because that many lines cannot be read.
 * The viewer can still switch between the two.
 */
export function ClassTrajectories({ title, lines: allLines, totalSteps, onlyFinished = false, scale, groupScope = false, stats }: ClassTrajectoriesProps) {
  const myGroup = allLines.find((line) => line.self)?.group ?? null;
  const groupLines = myGroup === null ? [] : allLines.filter((line) => line.group === myGroup);
  const canScope = groupScope && groupLines.length > 1 && groupLines.length < allLines.length;
  const [scope, setScope] = useState<'group' | 'class'>('group');
  const lines = canScope && scope === 'group' ? groupLines : allLines;
  const shown = onlyFinished ? lines.filter((line) => line.done) : lines;
  const waiting = lines.length - shown.length;
  const [override, setOverride] = useState<'chart' | 'table' | null>(null);
  const defaultView = shown.length < CHART_MAX_STUDENTS ? 'chart' : 'table';
  const view = override ?? defaultView;
  // Chart styles only exist for a handful of lines; beyond that the chart would be unreadable.
  const chartPossible = shown.length <= 12;

  if (shown.length === 0) {
    return (
      <Panel title={`${title}: class wealth trajectories`}>
        <p className="text-body-sm text-muted">Lines appear here as students finish.</p>
      </Panel>
    );
  }

  return (
    <Panel title={`${title}: ${shown.length} of ${lines.length} students`}>
      {canScope && (
        <div className="tab-row" role="tablist" aria-label="Choose whose results to show">
          {(['group', 'class'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={scope === option}
              className={scope === option ? 'tab tab--active' : 'tab'}
              onClick={() => setScope(option)}
            >
              {option === 'group' ? `My group (${groupLines.length})` : `Whole class (${allLines.length})`}
            </button>
          ))}
        </div>
      )}
      {chartPossible && (
        <div className="tab-row" role="tablist" aria-label="Choose how to show the class">
          {(['chart', 'table'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={view === option}
              className={view === option ? 'tab tab--active' : 'tab'}
              onClick={() => setOverride(option)}
            >
              {option === 'chart' ? 'Chart' : 'Ranking table'}
            </button>
          ))}
        </div>
      )}
      {view === 'chart' && chartPossible ? (
        <TrajectoryChart lines={shown} totalSteps={totalSteps} scale={scale} />
      ) : (
        <RankingTable lines={shown} totalSteps={totalSteps} />
      )}
      {stats && stats.length > 0 && (
        <div className="stat-row">
          {stats.map((stat) => (
            <StatTile key={stat.label} label={stat.label} value={stat.value} tone={stat.tone} />
          ))}
        </div>
      )}
      {waiting > 0 && <p className="text-caption text-muted">{waiting} still playing.</p>}
    </Panel>
  );
}
