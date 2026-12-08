import { CATEGORY_LABELS, LENS_LABELS } from '../viewmodels/categoryLabels';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { WaitNotice } from '../components/WaitNotice';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { AssignmentInvite } from '../components/AssignmentInvite';
import { StatTile } from '../components/StatTile';
import { formatMoney, formatSignedMoney } from '../../shared/format';
import type { Lens } from '../../engine/types';

/**
 * Screen 4: Round 1 results. Every classmate's path (a line chart for small classes, a ranking
 * table from 10 students up), your cards, and the reflection.
 */
export function RoundResultScreen() {
  const { game } = useGame();
  const round = game.getRound(1);
  const statistics = game.classStatistics(1);
  if (!round || !statistics) return null;

  const trajectory = round.trajectory();
  const finalWealth = trajectory[trajectory.length - 1];
  const entries = round.log.activeEntries();

  const lensCounts: Record<Lens, number> = { opportunity: 0, disruption: 0, support: 0 };
  entries.forEach((entry) => {
    lensCounts[entry.lens] += 1;
  });

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 1 results</h1>
      <div className="results-grid results-grid--cards">
        <Panel title="Cards you received">
          <ul className="card-list">
            {entries.map((entry) => (
              <li key={entry.turn} className="card-list__item" data-category={entry.category}>
                <span className="card-list__category">{CATEGORY_LABELS[entry.category]}</span>
                <span className="card-list__text">{entry.cardText}</span>
                <span className="card-list__amount">{formatSignedMoney(entry.wealthAfter - entry.wealthBefore)}</span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted">
            {(Object.keys(lensCounts) as Lens[]).map((lens) => `${lensCounts[lens]} ${LENS_LABELS[lens]}`).join(' · ')}
          </p>
          <StatTile label="Your final" value={formatMoney(finalWealth)} />
        </Panel>
        <ClassTrajectories
          title="Same start"
          lines={game.classLines(1)}
          totalSteps={round.totalTurns}
          onlyFinished
          groupScope
          stats={[
            { label: 'Whole-class median', value: formatMoney(statistics.finalMedian()) },
            { label: 'Whole-class gap (top ¼ vs bottom ¼)', value: formatMoney(statistics.gap()), tone: 'negative' },
          ]}
        />
      </div>

      <AssignmentInvite
        title="Discussion & assignment"
        text="Talk it through with your group, then answer each question on its own page. Your cards and charts stay next to the questions."
      />
      <WaitNotice
        open={game.canStartRoundTwo}
        waitingText="Waiting for your instructor to open Round 2. You can do the discussion while you wait."
        openText="Round 2 is open!"
      />
      <Button fullWidth disabled={!game.canStartRoundTwo} onClick={() => game.continueToRoundTwo()}>
        {game.canStartRoundTwo ? 'Continue to Round 2' : 'Waiting for your instructor…'}
      </Button>
    </Page>
  );
}
