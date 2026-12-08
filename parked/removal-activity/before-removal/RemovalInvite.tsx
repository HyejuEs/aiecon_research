import { useGame } from '../GameContext';
import { Button } from './Button';
import { Panel } from './Panel';

/** Shown on the results screens only while the instructor has the "remove one card" activity open. */
export function RemovalInvite() {
  const { game } = useGame();
  const round = game.removalRound;
  if (round === null) return null;

  return (
    <Panel title="Class activity: remove one card">
      <p className="text-body-sm">
        Your instructor opened an activity on Round {round}: if you could take out one card you drew, which would it be?
        You will see what changes for you and for the whole class.
      </p>
      <Button fullWidth disabled={!game.canOpenRemoval} onClick={() => game.openRemoval()}>
        {game.myRemoval ? 'See my answer and the class' : 'Join the activity'}
      </Button>
      {!game.canOpenRemoval && (
        <p className="text-caption text-muted text-center">Finish Round {round} first.</p>
      )}
    </Panel>
  );
}
