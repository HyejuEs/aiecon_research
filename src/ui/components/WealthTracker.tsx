import type { Round } from '../../engine/Round';
import { chartStepsOf } from '../viewmodels/chartSteps';
import { useGame } from '../GameContext';
import { RankingTable } from '../charts/RankingTable';
import { StepBars } from '../charts/StepBars';
import { TrajectoryChart } from '../charts/TrajectoryChart';
import { TrackerTable } from './TrackerTable';

/** Groups up to this size are drawn as one line each; bigger groups are tracked in a table. */
export const GROUP_CHART_MAX = 5;

/**
 * The one Wealth Tracker: every member of the student's group, live, one line each (a table for more
 * than five). Below it, the student's own change per turn, and the original turn table (collapsed).
 */
export function WealthTracker({ round }: { round: Round }) {
  const { game } = useGame();
  const steps = chartStepsOf(round);
  const lines = game.groupLines(round.roundNumber);
  const asChart = lines.length <= GROUP_CHART_MAX;

  return (
    <div className="stack">
      {asChart ? (
        <TrajectoryChart lines={lines} totalSteps={round.totalTurns} />
      ) : (
        <RankingTable lines={lines} totalSteps={round.totalTurns} />
      )}
      <p className="text-caption text-muted">What each of your cards changed</p>
      <StepBars steps={steps} totalSteps={round.totalTurns} rightMargin={asChart ? 104 : undefined} />
      <details className="tracker-details">
        <summary>Show my turns as a table</summary>
        <TrackerTable round={round} />
      </details>
    </div>
  );
}
