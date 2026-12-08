import { CATEGORY_LABELS } from '../viewmodels/categoryLabels';
import { useGame } from '../GameContext';
import { AssignmentInvite } from '../components/AssignmentInvite';
import { Button } from '../components/Button';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { PersonaCard } from '../components/PersonaCard';
import { StatTile } from '../components/StatTile';
import { formatMoney, formatSignedMoney } from '../../shared/format';
import { GiveUpStory } from '../components/GiveUpStory';

/** Round 3 results: who you were, what you gave up, your cards, and your group next to the class. */
export function RoundThreeResultScreen() {
  const { game } = useGame();
  const round = game.getRound(3);
  const choice = game.roundThreeChoice;
  const statistics = game.classStatistics(3);
  if (!round || !choice || !statistics) return null;

  const entries = round.log.activeEntries();
  const trajectory = round.trajectory();
  const preview = game.previewGiveUps(choice.persona, choice.paths);

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 3 results: {choice.persona.name}</h1>
      <PersonaCard persona={choice.persona} />
      <Panel title="What you gave up">
        <GiveUpStory paths={choice.paths} preview={preview} />
      </Panel>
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
          <StatTile label="Your final" value={formatMoney(trajectory[trajectory.length - 1])} />
        </Panel>
        <ClassTrajectories
          title="Persona & choices"
          lines={game.classLines(3)}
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
        text="Talk through your persona and what you gave up with your group, then answer each question."
      />
      <Button variant="dark" fullWidth onClick={() => game.leaveSession()}>
        Leave session
      </Button>
    </Page>
  );
}
