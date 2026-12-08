import { useState } from 'react';
import type { RoundNumber } from '../../engine/types';
import { ApiError } from '../../net/SessionApi';
import { buildClassFacts } from '../viewmodels/buildReflectionFacts';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Panel } from '../components/Panel';
import { RemovalClassView } from '../components/RemovalClassView';
import { ReflectionPanel } from '../components/ReflectionPanel';
import { StatTile } from '../components/StatTile';
import { formatMoney } from '../../shared/format';

const REDRAW_SUMMARY = {
  approval: 'Redraw needs your approval (1 per student per round).',
  off: 'Redraw is off.',
  oneFree: 'One free redraw per student per round.',
} as const;

/** Live instructor view: access code, controls, class lines, redraw requests and the roster. */
export function InstructorDashboard() {
  const { game } = useGame();
  const view = game.instructorView;
  const teacher = game.teacherSession;
  const [chartRound, setChartRound] = useState<RoundNumber>(1);
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  if (!view || !teacher) return null;

  const { status, players, redrawRequests } = view;
  const activeRound: RoundNumber = status.state === 'round2' ? 2 : 1;
  const shownRound = chartRound;
  const finishedInActive = players.filter((player) => player.rounds[activeRound]?.progress?.done).length;
  const pending = redrawRequests.filter((request) => request.status === 'pending');
  const decided = redrawRequests.length - pending.length;
  const removalEntries = status.removalRound
    ? players.flatMap((player) => {
        const choice = player.removals[status.removalRound as RoundNumber];
        return choice ? [{ label: player.name, self: false, choice }] : [];
      })
    : [];

  const run = async (action: () => Promise<void>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setError('');
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong.');
    }
  };

  const unfinished = players.length - finishedInActive;

  return (
    <Page wide topBarRight={<span className="tag">Instructor view</span>}>
      <h1 className="text-display-lg">Instructor dashboard</h1>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="results-grid">
        <Panel title="Session">
          <div className="stack">
            <div>
              <span className="text-caption text-muted">Access code (share with students)</span>
              <p className="access-code">{status.code}</p>
            </div>
            <div className="key-row">
              <div>
                <span className="text-caption text-muted">Instructor key (keep private)</span>
                <p className="key-row__value">{showKey ? teacher.teacherKey : '••••••••••••'}</p>
              </div>
              <Button variant="secondary" onClick={() => setShowKey((value) => !value)}>{showKey ? 'Hide' : 'Show'}</Button>
            </div>
            <div className="seat-bar" aria-label={`${status.joinedCount} of ${status.maxStudents} seats taken`}>
              <div className="seat-bar__fill" style={{ width: `${(status.joinedCount / status.maxStudents) * 100}%` }} />
            </div>
            <div className="stat-row">
              <StatTile label="Joined" value={`${status.joinedCount} / ${status.maxStudents}`} />
              <StatTile label="Finished this round" value={`${finishedInActive}`} />
              <StatTile label="Status" value={{ lobby: 'Lobby', round1: 'Round 1', round2: 'Round 2', closed: 'Closed' }[status.state]} />
            </div>
            <p className="text-body-sm text-muted">{REDRAW_SUMMARY[status.redrawMode]}</p>
            <div className="button-row">
              {status.state === 'lobby' && (
                <Button disabled={players.length === 0} onClick={() => void run(() => game.startRound(1))}>
                  Start Round 1
                </Button>
              )}
              {status.state === 'round1' && (
                <Button
                  onClick={() =>
                    void run(
                      () => game.startRound(2),
                      unfinished > 0 ? `${unfinished} student(s) have not finished Round 1. Open Round 2 anyway? Joining will be locked.` : undefined,
                    )
                  }
                >
                  Open Round 2
                </Button>
              )}
              {(status.state === 'lobby' || status.state === 'round1') && (
                <Button variant="secondary" onClick={() => void run(() => game.setJoinLocked(!status.joinLocked))}>
                  {status.joinLocked ? 'Unlock joining' : 'Lock joining'}
                </Button>
              )}
              {status.state !== 'closed' && (
                <Button variant="secondary" onClick={() => void run(() => game.closeSession(), 'End this session for everyone?')}>
                  End session
                </Button>
              )}
            </div>
          </div>
        </Panel>

        <div className="stack">
          <div className="tab-row" role="tablist">
            {([1, 2] as RoundNumber[]).map((round) => (
              <button
                key={round}
                type="button"
                role="tab"
                aria-selected={shownRound === round}
                className={shownRound === round ? 'tab tab--active' : 'tab'}
                onClick={() => setChartRound(round)}
              >
                Round {round}
              </button>
            ))}
          </div>
          <ClassTrajectories
            title={shownRound === 1 ? 'Round 1 · same start' : 'Round 2 · unequal start'}
            lines={game.teacherLines(shownRound)}
            totalSteps={status.totalTurns}
            stats={
              game.teacherStatistics(shownRound)?.finishedCount
                ? [
                    { label: 'Class median', value: formatMoney(game.teacherStatistics(shownRound)!.finalMedian()) },
                    { label: 'Top vs bottom gap', value: formatMoney(game.teacherStatistics(shownRound)!.gap()), tone: 'negative' as const },
                  ]
                : undefined
            }
          />
        </div>
      </div>

      <Panel title={`Redraw requests${pending.length > 0 ? ` (${pending.length} waiting)` : ''}`}>
        {redrawRequests.length === 0 && (
          <p className="text-body-sm text-muted">
            {status.redrawMode === 'approval' ? 'Requests from students will appear here.' : 'Not used with this redraw rule.'}
          </p>
        )}
        <ul className="request-list">
          {pending.map((request) => (
            <li key={request.id} className="request-list__item">
              <div>
                <strong>{request.playerName}</strong> · Round {request.round}, turn {request.turn}
                <p className="text-body-sm">“{request.cardText}”</p>
                <p className="text-body-sm text-muted">{request.reason}{request.note ? ` — ${request.note}` : ''}</p>
              </div>
              <div className="button-row">
                <Button onClick={() => void run(() => game.decideRedraw(request.id, true))}>Approve</Button>
                <Button variant="secondary" onClick={() => void run(() => game.decideRedraw(request.id, false))}>Keep card</Button>
              </div>
            </li>
          ))}
        </ul>
        {decided > 0 && <p className="text-caption text-muted">{decided} request(s) already answered.</p>}
      </Panel>

      <Panel title="Optional activity: remove one card">
        <p className="text-body-sm text-muted">
          After a round, each student picks one card they drew to take out and sees what changes for them and for the class.
          Students only see it while it is open.
        </p>
        <div className="button-row">
          {status.removalRound === null ? (
            <>
              <Button disabled={status.state === 'lobby'} onClick={() => void run(() => game.setRemovalRound(1))}>Open for Round 1</Button>
              <Button disabled={status.state !== 'round2' && status.state !== 'closed'} variant="secondary" onClick={() => void run(() => game.setRemovalRound(2))}>
                Open for Round 2
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => void run(() => game.setRemovalRound(null))}>
              Close activity (Round {status.removalRound})
            </Button>
          )}
        </div>
        {status.removalRound !== null && (
          <>
            <p className="text-caption text-muted">
              {removalEntries.length} of {players.length} students have answered for Round {status.removalRound}.
            </p>
            <RemovalClassView entries={removalEntries} />
          </>
        )}
      </Panel>

      <Panel title="Students">
        {players.length === 0 ? (
          <p className="text-body-sm text-muted">Nobody has joined yet. Share the access code.</p>
        ) : (
          <ul className="progress-list progress-list--wide">
            {players.map((player) => {
              const progress = player.rounds[activeRound]?.progress;
              const turns = progress?.cards.length ?? 0;
              const wealth = progress?.trajectory[progress.trajectory.length - 1] ?? player.rounds[activeRound]?.startingWealth;
              return (
                <li key={player.id} className="progress-list__item">
                  <span>{player.name}</span>
                  <span className="progress-list__bar">
                    <span className="progress-list__fill" style={{ width: `${(turns / status.totalTurns) * 100}%` }} />
                  </span>
                  <span className="text-muted">{progress?.done ? 'Done' : turns > 0 ? `Turn ${turns}` : 'Not started'}</span>
                  <span>{wealth === undefined ? '—' : formatMoney(wealth)}</span>
                  <span className="text-muted">{(progress?.redraws.length ?? 0) > 0 ? `${progress?.redraws.length} redraw` : ''}</span>
                  <button
                    type="button"
                    className="link-button link-button--small"
                    onClick={() => void run(() => game.kickPlayer(player.id), `Remove ${player.name}? Their seat and name are freed.`)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <ReflectionPanel
        title="Class discussion questions"
        buildFacts={(language) => buildClassFacts(game, language)}
        emptyHint="Wait until at least one student has finished a round."
      />

      <div className="button-row">
        <Button variant="secondary" onClick={() => game.leaveInstructor()}>Back</Button>
        <Button variant="secondary" onClick={() => game.signOutTeacher()}>Sign out of dashboard</Button>
      </div>
    </Page>
  );
}
