import { buildStudentFacts } from '../viewmodels/buildReflectionFacts';
import { useGame } from '../GameContext';
import { ChartScale } from '../charts/ChartScale';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Panel } from '../components/Panel';
import { RemovalInvite } from '../components/RemovalInvite';
import { ReflectionPanel } from '../components/ReflectionPanel';
import { formatMoney } from '../../shared/format';

/** Screen 6: every classmate's path in Round 1 and Round 2 side by side on the same axes, plus an at-a-glance table. */
export function CompareScreen() {
  const { game } = useGame();
  const roundOne = game.getRound(1);
  const roundTwo = game.getRound(2);
  const statsOne = game.classStatistics(1);
  const statsTwo = game.classStatistics(2);
  if (!roundOne || !roundTwo || !statsOne || !statsTwo) return null;

  const youOne = roundOne.trajectory();
  const youTwo = roundTwo.trajectory();
  const linesOne = game.classLines(1);
  const linesTwo = game.classLines(2);

  // One shared scale so both charts use identical axes.
  const sharedScale = ChartScale.fromValues([
    0, ...youOne, ...youTwo, ...linesOne.flatMap((line) => line.values), ...linesTwo.flatMap((line) => line.values),
  ]);

  const rows = [
    { label: 'Starting wealth', one: formatMoney(roundOne.startingWealth), two: formatMoney(roundTwo.startingWealth) },
    { label: 'Your final wealth', one: formatMoney(youOne[youOne.length - 1]), two: formatMoney(youTwo[youTwo.length - 1]) },
    { label: 'Class median (final)', one: formatMoney(statsOne.finalMedian()), two: formatMoney(statsTwo.finalMedian()) },
    { label: 'Top vs bottom gap', one: formatMoney(statsOne.gap()), two: formatMoney(statsTwo.gap()) },
  ];

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 1 vs. Round 2</h1>
      <div className="compare-grid">
        <ClassTrajectories title="Round 1 · same start" lines={linesOne} totalSteps={roundOne.totalTurns} scale={sharedScale} onlyFinished />
        <ClassTrajectories title="Round 2 · unequal start" lines={linesTwo} totalSteps={roundTwo.totalTurns} scale={sharedScale} onlyFinished />
      </div>
      <Panel title="At a glance">
        <table className="tracker-table">
          <thead>
            <tr>
              <th />
              <th className="tracker-table__number">Round 1</th>
              <th className="tracker-table__number">Round 2</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="tracker-table__number">{row.one}</td>
                <td className="tracker-table__number">{row.two}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <RemovalInvite />
      <ReflectionPanel
        title="Reflection: how did the starting point change things?"
        allowAnswer
        buildFacts={(language) => buildStudentFacts(game, language)}
        emptyHint="Finish both rounds first."
      />
      <Button variant="dark" fullWidth onClick={() => game.leaveSession()}>
        Leave session
      </Button>
    </Page>
  );
}
