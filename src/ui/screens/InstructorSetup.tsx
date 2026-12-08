import { useState } from 'react';
import type { RedrawMode } from '../../engine/types';
import { ApiError } from '../../net/SessionApi';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { TextField } from '../components/TextField';

const REDRAW_OPTIONS: { mode: RedrawMode; title: string; detail: string }[] = [
  {
    mode: 'approval',
    title: 'Instructor approval (recommended)',
    detail:
      'No free redraws. A student reports why a card does not fit and you approve or deny each report. A student can report again if the new card does not fit either; the dashboard shows how many each student used.',
  },
  {
    mode: 'off',
    title: 'No redraw',
    detail: 'The card is the card. Cards already follow each student\'s situation (for example, no layoff card unless employed).',
  },
  {
    mode: 'oneFree',
    title: 'One free redraw per round',
    detail: 'No approval needed, but the new card is final and the discarded card is recorded.',
  },
];

/** Create a new class session, or reopen one with its instructor key. */
export function InstructorSetup() {
  const { game } = useGame();
  const [maxStudents, setMaxStudents] = useState(24);
  const [totalTurns, setTotalTurns] = useState(4);
  const [groupSize, setGroupSize] = useState(4);
  const [syncTurns, setSyncTurns] = useState(true);
  const [redrawMode, setRedrawMode] = useState<RedrawMode>('approval');
  const [customCode, setCustomCode] = useState('');
  const [existingCode, setExistingCode] = useState('');
  const [existingKey, setExistingKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page wide topBarRight={<span className="tag">Instructor view</span>}>
      <h1 className="text-display-lg">Instructor setup</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="results-grid">
        <Panel title="Create a new session">
          <div className="stack">
            <TextField
              id="max-students"
              label="Maximum number of students"
              type="number"
              min={1}
              max={60}
              value={maxStudents}
              onChange={(event) => setMaxStudents(Number(event.target.value))}
            />
            <label className="text-field">
              <span className="text-field__label">Turns per round</span>
              <select className="text-field__input" value={totalTurns} onChange={(event) => setTotalTurns(Number(event.target.value))}>
                {[3, 4, 5, 6].map((turns) => (
                  <option key={turns} value={turns}>{turns} turns</option>
                ))}
              </select>
            </label>
            <label className="text-field">
              <span className="text-field__label">Students per group</span>
              <select className="text-field__input" value={groupSize} onChange={(event) => setGroupSize(Number(event.target.value))}>
                {[3, 4, 5, 6].map((size) => (
                  <option key={size} value={size}>About {size} per group</option>
                ))}
                <option value={0}>No groups (whole class together)</option>
              </select>
            </label>
            <label className="option-group__item">
              <input type="checkbox" checked={syncTurns} onChange={(event) => setSyncTurns(event.target.checked)} />
              <span>
                <strong>Groups draw each turn together</strong>
                <span className="text-body-sm text-muted option-group__detail">
                  A student can draw turn N only after everyone in their group finished turn N-1. Turn this off if someone
                  may be slow or offline; you can also remove a student who holds the group up.
                </span>
              </span>
            </label>
            <TextField
              id="custom-code"
              label="Access code (optional)"
              placeholder="Leave empty for a random code"
              maxLength={12}
              value={customCode}
              onChange={(event) => setCustomCode(event.target.value.toUpperCase())}
            />
            <fieldset className="option-group">
              <legend className="text-field__label">Discard &amp; redraw</legend>
              {REDRAW_OPTIONS.map((option) => (
                <label key={option.mode} className="option-group__item">
                  <input
                    type="radio"
                    name="redraw-mode"
                    checked={redrawMode === option.mode}
                    onChange={() => setRedrawMode(option.mode)}
                  />
                  <span>
                    <strong>{option.title}</strong>
                    <span className="text-body-sm text-muted option-group__detail">{option.detail}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <Button
              fullWidth
              disabled={busy}
              onClick={() => void run(() => game.createSession({ maxStudents, totalTurns, redrawMode, customCode, groupSize, syncTurns }))}
            >
              {busy ? 'Creating…' : 'Create session'}
            </Button>
          </div>
        </Panel>
        <Panel title="Reopen a session">
          <div className="stack">
            <p className="text-body-sm text-muted">
              Lost the page? Enter the access code and the instructor key you were given when you created the session.
            </p>
            <TextField id="existing-code" label="Access code" value={existingCode} onChange={(event) => setExistingCode(event.target.value.toUpperCase())} />
            <TextField id="existing-key" label="Instructor key" type="password" value={existingKey} onChange={(event) => setExistingKey(event.target.value)} />
            <Button
              variant="secondary"
              fullWidth
              disabled={busy || !existingCode || !existingKey}
              onClick={() => void run(() => game.openExistingSession(existingCode, existingKey))}
            >
              Open dashboard
            </Button>
          </div>
        </Panel>
      </div>
      <Button variant="secondary" onClick={() => game.leaveInstructor()}>
        Back
      </Button>
    </Page>
  );
}
