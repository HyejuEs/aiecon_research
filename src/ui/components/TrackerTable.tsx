import type { Round } from '../../engine/Round';
import { buildTrackerRows } from '../viewmodels/buildTrackerRows';

/** The Wealth Tracker: Turn, Life Event Summary, Change, Cumulative Wealth. */
export function TrackerTable({ round }: { round: Round }) {
  const rows = buildTrackerRows(round);
  return (
    <table className="tracker-table">
      <thead>
        <tr>
          <th>Turn</th>
          <th>Life Event Summary</th>
          <th className="tracker-table__number">Round-wide cards</th>
          <th className="tracker-table__number">Change</th>
          <th className="tracker-table__number">Cumulative Wealth</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.turn} className={row.isEmpty ? 'tracker-table__row--empty' : undefined}>
            <td>{row.turn}</td>
            <td>{row.summary}</td>
            <td className="tracker-table__number tracker-table__ongoing" title={row.ongoingTitle}>{row.ongoingText || '—'}</td>
            <td className={`tracker-table__number text-${row.changeSign === 'neutral' ? 'muted' : row.changeSign}`}>{row.changeText}</td>
            <td className="tracker-table__number">{row.cumulativeText}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
