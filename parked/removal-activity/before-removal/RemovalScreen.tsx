import { useState } from 'react';
import { ApiError } from '../../net/SessionApi';
import { formatMoney, formatSignedMoney } from '../../shared/format';
import { CATEGORY_LABELS, LENS_LABELS } from '../viewmodels/categoryLabels';
import { useGame } from '../GameContext';
import { CounterfactualChart } from '../charts/CounterfactualChart';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { RemovalClassView } from '../components/RemovalClassView';

/**
 * Optional class activity (opened by the instructor): "If you could take out ONE card from the
 * round you just played, which would it be?" The student sees the effect on their own path first,
 * locks in an answer, and then sees what the whole class chose.
 */
export function RemovalScreen() {
  const { game } = useGame();
  const roundNumber = game.removalRound;
  const round = roundNumber ? game.getRound(roundNumber) : null;
  const mine = game.myRemoval;
  const [picked, setPicked] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  if (!roundNumber || !round || !round.isComplete) {
    return (
      <Page wide topBarRight={game.displayName}>
        <h1 className="text-display-lg">Remove one card</h1>
        <p className="text-body-sm text-muted">The instructor has closed this activity.</p>
        <Button variant="secondary" onClick={() => game.closeRemoval()}>Back to results</Button>
      </Page>
    );
  }

  const entries = round.log.activeEntries().sort((a, b) => a.turn - b.turn);
  const selectedTurn = picked ?? mine?.turn ?? null;
  const preview = selectedTurn ? game.previewRemoval(roundNumber, selectedTurn) : null;
  const finalBefore = preview ? preview.before[preview.before.length - 1] : 0;
  const finalAfter = preview ? preview.after[preview.after.length - 1] : 0;
  const note = noteDraft ?? mine?.note ?? '';
  const unchanged = mine !== null && picked === null && noteDraft === null;

  const submit = async () => {
    if (!selectedTurn) return;
    setSending(true);
    setError('');
    try {
      await game.submitRemoval(roundNumber, selectedTurn, note);
      setPicked(null);
      setNoteDraft(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not send your answer.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Remove one card</h1>
      <p className="text-body-sm text-muted">
        Look at the {round.totalTurns} cards you drew in Round {roundNumber}. If you could take out just one, which would it be?
        Pick a card to see what your path would have been. Then lock in your answer to see what the class chose.
      </p>

      <div className="results-grid">
        <Panel title="Your cards">
          <ul className="removal-list">
            {entries.map((entry) => {
              const change = entry.wealthAfter - entry.wealthBefore;
              const active = selectedTurn === entry.turn;
              return (
                <li key={entry.turn}>
                  <button
                    type="button"
                    className={active ? 'removal-card removal-card--active' : 'removal-card'}
                    data-category={entry.category}
                    aria-pressed={active}
                    onClick={() => setPicked(entry.turn)}
                  >
                    <span className="removal-card__meta">
                      Turn {entry.turn} · {CATEGORY_LABELS[entry.category]} · {LENS_LABELS[entry.lens]}
                      {active && <span className="removal-card__badge">Selected</span>}
                    </span>
                    <span className="removal-card__text">{entry.cardText}</span>
                    <span className={`removal-card__amount text-${change >= 0 ? 'positive' : 'negative'}`}>{formatSignedMoney(change)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title={preview ? 'Your path without it' : 'Pick a card'}>
          {!preview && <p className="text-body-sm text-muted">Choose one of your cards to see what changes.</p>}
          {preview && (
            <>
              <CounterfactualChart before={preview.before} after={preview.after} removedTurn={preview.turn} />
              <p className="wealth-change text-center">
                <span className="text-muted">{formatMoney(finalBefore)}</span>
                <span className="wealth-change__arrow"> → </span>
                <strong>{formatMoney(finalAfter)}</strong>
                <span className={finalAfter >= finalBefore ? 'text-positive' : 'text-negative'}> ({formatSignedMoney(finalAfter - finalBefore)})</span>
              </p>
              {preview.droppedTexts.length > 0 && (
                <p className="note">
                  Taking this out also removes {preview.droppedTexts.length === 1 ? 'a later card that depended' : 'later cards that depended'} on it:{' '}
                  {preview.droppedTexts.map((text) => `“${text}”`).join(', ')}.
                </p>
              )}
              <label className="text-field">
                <span className="text-field__label">Why this one? (the class will see it without your name)</span>
                <textarea
                  className="text-field__input"
                  rows={2}
                  maxLength={400}
                  value={note}
                  onChange={(event) => setNoteDraft(event.target.value)}
                />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <Button fullWidth disabled={sending || unchanged} onClick={() => void submit()}>
                {sending ? 'Sending…' : mine ? (unchanged ? 'Answer locked in' : 'Change my answer') : 'Lock in my answer'}
              </Button>
            </>
          )}
        </Panel>
      </div>

      {mine ? (
        <RemovalClassView
          entries={game.classRemovals.map((entry, index) => ({
            label: entry.self ? 'You' : `Student ${index < 26 ? String.fromCharCode(65 + index) : index + 1}`,
            self: entry.self,
            choice: entry.choice,
          }))}
        />
      ) : (
        <p className="text-caption text-muted text-center">Lock in your answer to see what everyone else chose.</p>
      )}

      <Button variant="secondary" onClick={() => game.closeRemoval()}>Back to results</Button>
    </Page>
  );
}
