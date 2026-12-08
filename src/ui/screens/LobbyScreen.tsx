import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Guide } from '../components/Guide';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { StatTile } from '../components/StatTile';

/** Waiting room: the student has joined and waits until the instructor opens Round 1. */
export function LobbyScreen() {
  const { game } = useGame();
  const status = game.sessionStatus;

  return (
    <Page topBarRight={game.displayName}>
      <div className="join-screen">
        <h1 className="text-display-lg text-center">You're in!</h1>
        <Panel>
          <div className="stack">
            <Guide message="Welcome! Wait here until your instructor starts." steps={['Wait', 'Draw 4 cards', 'Discuss']} activeStep={0} />
            <p className="lobby-pulse text-center" role="status">
              Waiting for your instructor to start Round 1…
            </p>
            <div className="stat-row">
              <StatTile label="Access code" value={status?.code ?? '—'} />
              <StatTile label="Students joined" value={status ? `${status.joinedCount} / ${status.maxStudents}` : '—'} />
            </div>
          </div>
        </Panel>
        <Button variant="secondary" onClick={() => game.leaveSession()}>
          Leave session
        </Button>
      </div>
    </Page>
  );
}
