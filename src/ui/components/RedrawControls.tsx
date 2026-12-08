import { useState } from 'react';
import { ApiError } from '../../net/SessionApi';
import { useGame } from '../GameContext';
import { Button } from './Button';

const REASONS = [
  'It contradicts a card I already drew',
  'It is impossible in my situation',
  'The card text looks like a mistake',
  'Other (explain below)',
];

/**
 * Everything about "Discard & redraw", driven by the session rule the instructor chose:
 *  - off: no button, just a short explanation
 *  - approval: the student reports why the card does not fit and the instructor decides
 *  - oneFree: one redraw per round, with a confirmation because the new card is final
 */
export function RedrawControls() {
  const { game } = useGame();
  const redraw = game.redrawState;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  if (!redraw) return null;
  const { mode, decision, request } = redraw;

  if (mode === 'off') {
    return <p className="text-caption text-muted text-center">Redraw is off. The card you draw is the card you play.</p>;
  }

  if (request?.status === 'pending') {
    return (
      <div className="redraw-box redraw-box--waiting" role="status">
        <p className="text-body-sm"><strong>Waiting for your instructor…</strong> They are reviewing your report.</p>
        <Button variant="secondary" fullWidth onClick={() => void game.dismissRedrawRequest()}>
          Keep this card instead
        </Button>
      </div>
    );
  }
  if (request?.status === 'denied') {
    return (
      <div className="redraw-box" role="status">
        <p className="text-body-sm">Your instructor kept this card. It fits the rules of the game, so you play it.</p>
        <Button variant="secondary" fullWidth onClick={() => void game.dismissRedrawRequest()}>
          OK
        </Button>
      </div>
    );
  }
  if (request?.status === 'approved') {
    return (
      <div className="redraw-box redraw-box--approved" role="status">
        <p className="text-body-sm"><strong>Your instructor approved the redraw.</strong> Press the button to draw a new card. This card will be marked as discarded.</p>
        <Button fullWidth onClick={() => game.useApprovedRedraw()}>Draw a new card</Button>
      </div>
    );
  }

  if (!decision.allowed) {
    return <p className="text-caption text-muted text-center">{decision.message}</p>;
  }

  if (!open) {
    return (
      <div className="stack stack--tight">
        <Button variant="secondary" fullWidth onClick={() => setOpen(true)}>
          {mode === 'approval' ? "Report: this card doesn't fit" : 'Redraw (once per round)'}
        </Button>
        <p className="text-caption text-muted text-center">{decision.message}</p>
      </div>
    );
  }

  if (mode === 'oneFree') {
    return (
      <div className="redraw-box">
        <p className="text-body-sm">The new card is final and this one will be marked as discarded in your record.</p>
        <div className="redraw-box__actions">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={() => {
              game.discardAndRedraw();
              setOpen(false);
            }}
          >
            Redraw
          </Button>
        </div>
      </div>
    );
  }

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await game.requestRedraw(reason, note);
      setOpen(false);
      setNote('');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not send the report.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="redraw-box">
      <label className="text-field">
        <span className="text-field__label">What is wrong with this card?</span>
        <select className="text-field__input" value={reason} onChange={(event) => setReason(event.target.value)}>
          {REASONS.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label className="text-field">
        <span className="text-field__label">Details for your instructor</span>
        <textarea
          className="text-field__input"
          rows={2}
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="For example: I already own a home, so I cannot buy one."
        />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="redraw-box__actions">
        <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={sending} onClick={() => void send()}>
          {sending ? 'Sending…' : 'Send to instructor'}
        </Button>
      </div>
    </div>
  );
}
