import { useEffect, useRef, useState } from 'react';
import { DISCUSSION_QUESTIONS } from '../../data/discussionQuestions';
import type { Lens, RoundNumber } from '../../engine/types';
import type { ReflectionResult } from '../../shared/api';
import { formatMoney, formatSignedMoney } from '../../shared/format';
import { useGame } from '../GameContext';
import { Button } from '../components/Button';
import { ClassTrajectories } from '../components/ClassTrajectories';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { StatTile } from '../components/StatTile';
import { buildStudentFacts } from '../viewmodels/buildReflectionFacts';
import { CATEGORY_LABELS, LENS_LABELS } from '../viewmodels/categoryLabels';

const finalOf = (values: readonly number[]) => values[values.length - 1] ?? 0;

/** Answers are kept in this browser tab so a reload does not lose what was typed. */
function useSavedAnswers(storageKey: string) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  });
  const set = (id: string, value: string) =>
    setAnswers((current) => {
      const next = { ...current, [id]: value };
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Private mode: the answers still work for this visit.
      }
      return next;
    });
  return [answers, set] as const;
}

function QuestionBox({ number, text, value, onChange }: { number: number; text: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="question-box">
      <span className="question-box__text"><span className="question-box__number">{number}</span>{text}</span>
      <textarea className="text-field__input" rows={4} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Your answer" />
    </label>
  );
}

/** The numbers a question refers to for one round: your result, your group, and your cards. */
function RoundData({ roundNumber }: { roundNumber: RoundNumber }) {
  const { game } = useGame();
  const round = game.getRound(roundNumber);
  const statistics = game.classStatistics(roundNumber);
  if (!round || !statistics) return null;

  const lines = game.classLines(roundNumber);
  const myGroup = lines.find((line) => line.self)?.group ?? null;
  const groupDone = lines.filter((line) => line.done && (myGroup === null || line.group === myGroup));
  const rank = [...groupDone].sort((a, b) => finalOf(b.values) - finalOf(a.values)).findIndex((line) => line.self) + 1;
  const trajectory = round.trajectory();
  const entries = round.log.activeEntries();
  const lensCounts: Record<Lens, number> = { opportunity: 0, disruption: 0, support: 0 };
  entries.forEach((entry) => {
    lensCounts[entry.lens] += 1;
  });

  return (
    <div className="stack">
      <div className="stat-row">
        <StatTile label="You started" value={formatMoney(round.startingWealth)} />
        <StatTile label="You finished" value={formatMoney(finalOf(trajectory))} />
        {rank > 0 && <StatTile label="Rank in group" value={`#${rank} of ${groupDone.length}`} />}
      </div>
      <div className="results-grid results-grid--cards">
      <Panel title="Your cards">
        <ul className="card-list">
          {entries.map((entry) => (
            <li key={entry.turn} className="card-list__item" data-category={entry.category}>
              <span className="card-list__category">{CATEGORY_LABELS[entry.category]}</span>
              <span className="card-list__text">{entry.cardText}</span>
              <span className="card-list__amount">{formatSignedMoney(entry.wealthAfter - entry.wealthBefore)}</span>
            </li>
          ))}
        </ul>
        <p className="text-caption text-muted">
          {(Object.keys(lensCounts) as Lens[]).map((lens) => `${lensCounts[lens]} ${LENS_LABELS[lens]}`).join(' · ')}
        </p>
      </Panel>
      <ClassTrajectories
        title={{ 1: 'Same start', 2: 'Unequal start', 3: 'Persona & choices' }[roundNumber]}
        lines={lines}
        totalSteps={round.totalTurns}
        onlyFinished
        groupScope
        stats={[
          { label: 'Whole-class median', value: formatMoney(statistics.finalMedian()) },
          { label: 'Whole-class gap (top ¼ vs bottom ¼)', value: formatMoney(statistics.gap()), tone: 'negative' },
        ]}
      />
      </div>
    </div>
  );
}

/**
 * Discussion and assignment on their own page. The data (charts, cards, money) sits on the left;
 * every question on the right has its own answer box. The shared questions come from
 * data/discussionQuestions.ts; the personalized ones are written by the local model (or a template)
 * from this student's own cards.
 */
export function AssignmentScreen() {
  const { game } = useGame();
  const stage = game.assignmentStage;
  const completed = ([1, 2, 3] as RoundNumber[]).filter((number) => game.getRound(number)?.isComplete);
  const lastShown = { round1: 1, final: 2, round3: 3 }[stage];
  const shownRounds = completed.filter((number) => number <= lastShown);
  const [tab, setTab] = useState<RoundNumber>(shownRounds[shownRounds.length - 1] ?? 1);
  const code = game.sessionStatus?.code ?? 'session';
  const [answers, setAnswer] = useSavedAnswers(`aiecon.answers.${code}.${game.displayName}.${stage}`);

  const [result, setResult] = useState<ReflectionResult | null>(() => game.savedReflection(stage));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);

  const generate = async () => {
    const facts = buildStudentFacts(game, 'en');
    if (!facts) {
      setError('Finish the round first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const written = await game.reflect(facts);
      game.saveReflection(stage, written);
      setResult(written);
    } catch {
      setError('Could not reach the class server. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  // Start writing the personal questions as soon as the page opens; the shared ones can be answered meanwhile.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!result) void generate(); // written once; kept until the student asks for new ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The group fills in as classmates finish, so this is computed on every render.
  const fixed = (() => {
    const round = game.getRound(lastShown as RoundNumber);
    const choice = game.roundThreeChoice;
    const lines = round ? game.classLines(round.roundNumber) : [];
    const myGroup = lines.find((line) => line.self)?.group ?? null;
    const done = lines
      .filter((line) => line.done && (myGroup === null || line.group === myGroup))
      .sort((a, b) => finalOf(b.values) - finalOf(a.values));
    const strip = (label: string) => label.replace(/ \(you\)$/, '');
    const fill = (text: string) =>
      text
        .replace('{top}', done[0] ? strip(done[0].label) : 'the top student')
        .replace('{topFinal}', done[0] ? formatMoney(finalOf(done[0].values)) : '—')
        .replace('{bottom}', done.length > 1 ? strip(done[done.length - 1].label) : 'the bottom student')
        .replace('{bottomFinal}', done.length > 1 ? formatMoney(finalOf(done[done.length - 1].values)) : '—')
        .replaceAll('{persona}', choice?.persona.name ?? 'your persona')
        .replace('{gaveUp}', choice && choice.paths.length > 0 ? game.pathTitles(choice.paths).join(', ') : 'nothing');
    return DISCUSSION_QUESTIONS.filter((question) => question.stage === stage).map((question) => ({ ...question, text: fill(question.text) }));
  })();

  const sections = [...new Set(fixed.map((question) => question.section))];
  const asText = (): string => {
    const lines: string[] = [`Discussion & assignment (${game.displayName})`, ''];
    let counter = 0;
    sections.forEach((section) => {
      lines.push(section);
      fixed.filter((question) => question.section === section).forEach((question) => {
        counter += 1;
        lines.push(`${counter}. ${question.text}`, answers[question.id] || '(no answer)', '');
      });
    });
    if (result) {
      lines.push('Your personalized questions');
      result.questions.forEach((question, index) => {
        lines.push(`${index + 1}. ${question}`, answers[`ai-${index}`] || '(no answer)', '');
      });
      lines.push(`Reflection assignment: ${result.assignment.title}`, result.assignment.prompt);
      result.assignment.steps.forEach((step, index) => lines.push(`  ${index + 1}) ${step}`));
      lines.push(answers['assignment'] || '(no answer)');
    }
    return lines.join('\n');
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([asText()], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'discussion-and-assignment.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  let number = 0;

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">{{ round1: 'Discussion & assignment: Round 1', final: 'Discussion & assignment: both rounds', round3: 'Discussion & assignment: Round 3' }[stage]}</h1>
      <div className="stack">
        <div className="stack">
          {shownRounds.length > 1 && (
            <div className="tab-row" role="tablist" aria-label="Choose a round">
              {shownRounds.map((roundNumber) => (
                <button
                  key={roundNumber}
                  type="button"
                  role="tab"
                  aria-selected={tab === roundNumber}
                  className={tab === roundNumber ? 'tab tab--active' : 'tab'}
                  onClick={() => setTab(roundNumber)}
                >
                  Round {roundNumber}
                </button>
              ))}
            </div>
          )}
          <RoundData roundNumber={shownRounds.includes(tab) ? tab : (shownRounds[0] ?? 1)} />
        </div>

        <div className="stack">
          {sections.map((section) => (
            <Panel key={section} title={section}>
              <div className="stack">
                {fixed.filter((question) => question.section === section).map((question) => {
                  number += 1;
                  return (
                    <QuestionBox key={question.id} number={number} text={question.text} value={answers[question.id] ?? ''} onChange={(value) => setAnswer(question.id, value)} />
                  );
                })}
              </div>
            </Panel>
          ))}

          <Panel title="Your personalized questions">
            {loading && <p className="text-body-sm text-muted" role="status">Writing questions from your own cards… (about 15 seconds). They stay until you press “Write new questions”.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            {result && (
              <div className="stack">
                <span className={`tag tag--${result.source}`}>
                  {{ ai: `Written by ${result.model}`, mixed: `Partly written by ${result.model}`, template: 'Template' }[result.source]}
                </span>
                {result.source === 'mixed' && (
                  <p className="text-caption text-muted">
                    Question {(result.templateSlots ?? []).map((slot) => slot + 1).join(' and ')} use the template, because the model’s wording did not mention your own cards or numbers.
                  </p>
                )}
                {result.questions.map((question, index) => (
                  <QuestionBox key={question} number={number + index + 1} text={question} value={answers[`ai-${index}`] ?? ''} onChange={(value) => setAnswer(`ai-${index}`, value)} />
                ))}
              </div>
            )}
            {!loading && (
              <Button variant="secondary" onClick={() => void generate()}>{result ? 'Write new questions' : 'Try again'}</Button>
            )}
          </Panel>

          {result && (
            <Panel title={`Reflection assignment: ${result.assignment.title}`}>
              <div className="stack">
                <p>{result.assignment.prompt}</p>
                <ol className="reflection__questions">
                  {result.assignment.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <label className="question-box">
                  <span className="question-box__text">Your reflection</span>
                  <textarea className="text-field__input" rows={8} value={answers['assignment'] ?? ''} onChange={(event) => setAnswer('assignment', event.target.value)} />
                </label>
              </div>
            </Panel>
          )}

          <div className="button-row">
            <Button variant="secondary" onClick={download}>Download my answers (.txt)</Button>
            <Button variant="secondary" onClick={() => void navigator.clipboard?.writeText(asText())}>Copy</Button>
            <Button onClick={() => game.closeAssignment()}>Back to results</Button>
          </div>
        </div>
      </div>
    </Page>
  );
}
