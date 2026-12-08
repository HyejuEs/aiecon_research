import type { TrajectoryLine } from '../../engine/Game';
import { formatMoney, formatSignedMoney } from '../../shared/format';

interface RankingTableProps {
  lines: readonly TrajectoryLine[];
  totalSteps: number;
}

interface Row {
  line: TrajectoryLine;
  rank: number | null;
  current: number;
}

/** Finished students by final wealth (ties share a rank), then students still playing. */
function buildRows(lines: readonly TrajectoryLine[]): Row[] {
  const rows = lines.map((line) => {
    const current = line.values[line.values.length - 1] ?? 0;
    return { line, rank: null as number | null, current };
  });
  const finished = rows.filter((row) => row.line.done).sort((a, b) => b.current - a.current);
  finished.forEach((row, index) => {
    row.rank = index > 0 && finished[index - 1].current === row.current ? finished[index - 1].rank : index + 1;
  });
  const playing = rows.filter((row) => !row.line.done).sort((a, b) => b.current - a.current);
  return [...finished, ...playing];
}

/**
 * Ranking table for larger classes: who finished where and how each turn moved them. Turn cells are
 * tinted green or red by what that turn did; the viewer's own row is outlined instead of filled, so
 * the tints stay readable. Start and net columns are left out so the table fits beside the cards.
 */
export function RankingTable({ lines, totalSteps }: RankingTableProps) {
  const rows = buildRows(lines);
  const finishedCount = rows.filter((row) => row.line.done).length;
  const you = rows.find((row) => row.line.self);

  return (
    <div className="stack stack--tight">
      {you && you.rank !== null && (
        <p className="ranking-you" role="status">
          You are <strong>#{you.rank}</strong> of {finishedCount} finished, with {formatMoney(you.current)}.
        </p>
      )}
      <div className="ranking-scroll">
        <table className="ranking-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Student</th>
              {Array.from({ length: totalSteps }, (_, index) => (
                <th key={index} className="tracker-table__number">T{index + 1}</th>
              ))}
              <th className="tracker-table__number">Final</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ line, rank, current }) => (
              <tr key={line.label} className={line.self ? 'ranking-table__you' : undefined}>
                <td>{rank ?? '…'}</td>
                <td className="ranking-table__name">{line.label}{!line.done && <span className="text-muted"> · playing</span>}</td>
                {Array.from({ length: totalSteps }, (_, index) => {
                  const value = line.values[index + 1];
                  if (value === undefined) return <td key={index} className="tracker-table__number text-muted">—</td>;
                  const change = value - line.values[index];
                  return (
                    <td
                      key={index}
                      className={`tracker-table__number ranking-table__cell ranking-table__cell--${change > 0 ? 'up' : change < 0 ? 'down' : 'flat'}`}
                      title={`${formatSignedMoney(change)} this turn`}
                    >
                      {formatMoney(value)}
                    </td>
                  );
                })}
                <td className="tracker-table__number"><strong>{formatMoney(current)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
