import { useState } from 'react';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Guide } from '../components/Guide';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { formatMoney } from '../../shared/format';

/**
 * Round 2: everyone draws their own starting money. Once drawn, the amount is visible to the
 * student's group, so the group can see right away who starts ahead and who starts behind.
 */
export function RoundTwoIntroScreen() {
  const { game } = useGame();
  const round = game.getRound(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!round) return null;

  const revealed = game.startRevealed(2);
  const group = game.groupInfo;

  const draw = async () => {
    setBusy(true);
    setError('');
    try {
      await game.revealStart(2);
    } catch {
      setError('Could not reach the class server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 2: a different starting point</h1>
      <Guide
        mood={revealed ? 'wow' : 'happy'}
        steps={['Draw your money', 'See your group', 'Start']}
        activeStep={revealed ? 1 : 0}
        message={revealed ? 'Look at your group: who starts ahead? Then start Round 2.' : 'This time nobody starts equal. Draw your starting money!'}
      />
      <div className="results-grid">
        <Panel title="Your starting money">
          <div className="stack stack--center">
            {revealed ? (
              <p className="text-display-xl money-reveal">{formatMoney(round.startingWealth)}</p>
            ) : (
              <p className="text-display-xl text-muted">$ ? ? ?</p>
            )}
            {!revealed && (
              <Button fullWidth disabled={busy} onClick={() => void draw()}>
                {busy ? 'Drawing…' : 'Draw starting money'}
              </Button>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
        </Panel>
        {group && group.members.length > 1 && (
          <Panel title={`Group ${group.number}: who starts where`}>
            <ul className="start-list">
              {[...group.members]
                .sort((a, b) => (b.revealedStart[2] ?? -Infinity) - (a.revealedStart[2] ?? -Infinity))
                .map((member) => (
                  <li key={member.name} className={member.self ? 'start-list__item start-list__item--you' : 'start-list__item'}>
                    <span>{member.name}{member.self ? ' (you)' : ''}</span>
                    <strong>{member.revealedStart[2] === undefined ? 'not drawn yet' : formatMoney(member.revealedStart[2])}</strong>
                  </li>
                ))}
            </ul>
          </Panel>
        )}
      </div>
      <Button fullWidth disabled={!revealed} onClick={() => game.beginRoundTwo()}>
        {revealed ? 'Start Round 2' : 'Draw your starting money first'}
      </Button>
    </Page>
  );
}
