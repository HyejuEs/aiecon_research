import { useGame } from '../GameContext';
import { ChartScale } from '../charts/ChartScale';
import { Button } from '../components/Button';
import { WaitNotice } from '../components/WaitNotice';
import { Page } from '../components/Page';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Panel } from '../components/Panel';
import { AssignmentInvite } from '../components/AssignmentInvite';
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
    { label: 'Whole-class median (final)', one: formatMoney(statsOne.finalMedian()), two: formatMoney(statsTwo.finalMedian()) },
    { label: 'Whole-class gap (top ¼ vs bottom ¼)', one: formatMoney(statsOne.gap()), two: formatMoney(statsTwo.gap()) },
  ];

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 1 vs. Round 2</h1>
      <div className="compare-grid">
        <ClassTrajectories title="Round 1 · same start" lines={linesOne} totalSteps={roundOne.totalTurns} scale={sharedScale} onlyFinished groupScope />
        <ClassTrajectories title="Round 2 · unequal start" lines={linesTwo} totalSteps={roundTwo.totalTurns} scale={sharedScale} onlyFinished groupScope />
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
      <AssignmentInvite
        title="Discussion & assignment"
        text="Compare your two rounds with your group, then answer each question on its own page."
      />
      <WaitNotice
        open={game.canStartRoundThree}
        waitingText="Waiting for your instructor to open Round 3. You can do the discussion while you wait."
        openText="Round 3 is open!"
      />
      <Button fullWidth disabled={!game.canStartRoundThree} onClick={() => game.continueToRoundThree()}>
        {game.canStartRoundThree ? 'Continue to Round 3' : 'Waiting for your instructor…'}
      </Button>
      <Button variant="dark" fullWidth onClick={() => game.leaveSession()}>
        Leave session
      </Button>
    </Page>
  );
}
