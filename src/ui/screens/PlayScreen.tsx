import { CATEGORY_ORDER } from '../viewmodels/categoryLabels';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Guide } from '../components/Guide';
import { CardDeck } from '../components/CardDeck';
import { Avatar } from '../components/Avatar';
import { PersonaCard } from '../components/PersonaCard';
import { personaLine } from '../../engine/personaLine';
import { CategoryChip } from '../components/CategoryChip';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { RedrawControls } from '../components/RedrawControls';
import { RoundStrip } from '../components/RoundStrip';
import { ScenarioCard } from '../components/ScenarioCard';
import { WealthHeader } from '../components/WealthHeader';
import { WealthTracker } from '../components/WealthTracker';
import { formatMoney, formatSignedMoney } from '../../shared/format';

/**
 * Screens 2 and 3 (and the same screen in Round 2).
 * Before drawing: deck + "Draw a card". After drawing: the card, wealth before/after, and the choices.
 * The Wealth Tracker graph grows with every card.
 */
export function PlayScreen() {
  const { game } = useGame();
  const round = game.activeRound;
  if (!round) return null;

  const entry = round.currentEntry;
  const completedTurns = entry ? round.currentTurn : round.currentTurn - 1;
  const roundTitle = { 1: 'Same start', 2: 'Unequal start', 3: 'Persona & choices' }[round.roundNumber];
  const persona = round.roundNumber === 3 ? game.roundThreeChoice?.persona : undefined;
  const redrawStatus = game.redrawState?.request?.status;
  const waitingForInstructor = redrawStatus === 'pending' || redrawStatus === 'approved';
  const replaced = entry ? round.log.allEntries().filter((item) => item.discarded && item.turn === round.currentTurn) : [];
  const waitingForGroup = game.groupWaitingFor();

  return (
    <Page
      topBarRight={game.displayName}
      strip={
        <RoundStrip
          roundNumber={round.roundNumber}
          title={roundTitle}
          completedTurns={completedTurns}
          totalTurns={round.totalTurns}
          caption={`Turn ${round.currentTurn} of ${round.totalTurns}`}
          walker={persona ? <Avatar avatar={persona.avatar} size={34} /> : undefined}
        />
      }
    >
      <Guide
        character={persona ? <Avatar avatar={persona.avatar} size={56} label={persona.name} /> : undefined}
        mood={entry?.startsOngoing ? 'wow' : 'happy'}
        steps={['Draw', 'Read', 'Next turn']}
        activeStep={entry ? 1 : 0}
        message={
          entry
            ? entry.startsOngoing
              ? 'This card keeps working every turn. Read it, then press Next turn.'
              : 'Read your card. Then press Next turn.'
            : waitingForGroup.length > 0
              ? `Hold on: ${waitingForGroup.join(', ')} still finishing the last turn.`
              : `Turn ${round.currentTurn}: draw your card.`
        }
      />

      {persona && <PersonaCard persona={persona} compact />}
      <WealthHeader wealth={round.wealth} startingWealth={round.startingWealth} />

      {entry ? (
        <div className="play-grid">
          <div className="stack" key={`${round.currentTurn}-${entry.cardId}`}>
            {replaced.length > 0 && (
              <div className="round-wide-note">
                <strong>↻ Redrawn card (approved by your instructor)</strong>
                <p className="text-body-sm">Replaced: {replaced.map((item) => `“${item.cardText}”`).join(', ')}</p>
              </div>
            )}
            {entry.startsOngoing && (
              <div className="round-wide-alert" role="alert">
                <strong>↻ Round-wide card</strong>
                <span>
                  This one keeps working. At the start of each of your next {entry.startsOngoing.remainingTurns} turn
                  {entry.startsOngoing.remainingTurns === 1 ? '' : 's'}: {formatSignedMoney(entry.startsOngoing.amountPerTurn)}.
                  It shows in your tracker every turn.
                </span>
              </div>
            )}
            {entry.ongoing.length > 0 && (
              <div className="round-wide-note">
                <strong>↻ Earlier cards still at work this turn</strong>
                <ul>
                  {entry.ongoing.map((item) => (
                    <li key={item.cardId}>
                      {item.cardText} <strong>{formatSignedMoney(item.amount)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ScenarioCard entry={entry} />
            <p className="wealth-change text-center">
              <span className="text-muted">{formatMoney(entry.wealthBefore)}</span>
              <span className="wealth-change__arrow"> → </span>
              <strong>{formatMoney(entry.wealthAfter)}</strong>
            </p>
          </div>
          <div className="stack">
            <Button fullWidth disabled={waitingForInstructor} onClick={() => game.nextTurn()}>
              {round.isLastTurn ? 'See results' : 'Next turn'}
            </Button>
            <RedrawControls />
          </div>
        </div>
      ) : (
        <div className="play-grid">
          <div className="stack stack--center">
            <CardDeck />
          </div>
          <div className="stack">
            <div className="chip-row">
              {CATEGORY_ORDER.map((category) => (
                <CategoryChip key={category} category={category} />
              ))}
            </div>
            <Button fullWidth disabled={waitingForGroup.length > 0} onClick={() => game.drawCard()}>
              {waitingForGroup.length > 0 ? `Waiting for ${waitingForGroup.join(', ')}…` : 'Draw a card'}
            </Button>
          </div>
        </div>
      )}

      {persona && entry && (
        <div className="persona-line">
          <Avatar avatar={persona.avatar} size={44} label={persona.name} />
          <p>{personaLine(persona, entry)}</p>
        </div>
      )}

      <Panel title="Wealth Tracker">
        <WealthTracker round={round} />
      </Panel>
    </Page>
  );
}
