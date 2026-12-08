import { useState } from 'react';
import { ApiError } from '../../net/SessionApi';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { TextField } from '../components/TextField';

/** Friendly wording for each reason a join can fail. */
function messageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (error.code) {
    case 'SESSION_NOT_FOUND':
      return 'We could not find that access code. Check it with your instructor.';
    case 'SESSION_FULL':
      return 'This session is full. Ask your instructor for help.';
    case 'JOIN_LOCKED':
      return 'Your instructor has locked the session. Ask them to unlock it.';
    case 'JOIN_CLOSED':
      return 'This session has already moved on and is not accepting new students.';
    case 'NAME_TAKEN':
      return 'That display name is already used in this session. Add an initial or number.';
    case 'RATE_LIMITED':
      return 'Too many tries. Wait a minute and try again.';
    default:
      return error.message;
  }
}

/** Screen 1: enter the access code from the instructor and a display name (no account). */
export function JoinScreen() {
  const { game } = useGame();
  const [accessCode, setAccessCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await game.joinSession(accessCode, displayName);
    } catch (caught) {
      setError(messageFor(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <form
        className="join-screen"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h1 className="text-display-lg text-center">Join your class session</h1>
        <p className="text-body-sm text-muted text-center">
          Enter the access code your instructor shared. You need it to play.
        </p>
        <Panel>
          <div className="stack">
            <TextField
              id="access-code"
              label="Access code"
              placeholder="e.g. K7M2QX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
              className="text-field__input text-field__input--code"
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value.toUpperCase())}
            />
            <TextField
              id="display-name"
              label="Display name"
              placeholder="Your name or nickname"
              maxLength={24}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button
              fullWidth
              type="submit"
              disabled={busy || accessCode.trim().length === 0 || displayName.trim().length === 0}
            >
              {busy ? 'Joining…' : 'Join session'}
            </Button>
          </div>
        </Panel>
        <button type="button" className="link-button" onClick={() => game.openInstructor()}>
          I'm the instructor
        </button>
      </form>
    </Page>
  );
}
