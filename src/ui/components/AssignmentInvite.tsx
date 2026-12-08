import { useGame } from '../GameContext';
import { Button } from './Button';
import { Panel } from './Panel';

/** On the results screens: a single entry to the discussion and assignment page. */
export function AssignmentInvite({ title, text }: { title: string; text: string }) {
  const { game } = useGame();
  return (
    <Panel title={title}>
      <p className="text-body-sm">{text}</p>
      <Button fullWidth onClick={() => game.openAssignment()}>
        Open discussion &amp; assignment
      </Button>
    </Panel>
  );
}
