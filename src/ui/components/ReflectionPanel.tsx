import { useEffect, useState } from 'react';
import type { AiStatus, ReflectionFacts, ReflectionLanguage, ReflectionResult } from '../../shared/api';
import { useGame } from '../GameContext';
import { Button } from './Button';
import { Panel } from './Panel';

/** The one language used for questions and assignments. Change to 'ko' for Korean. */
const REFLECTION_LANGUAGE: ReflectionLanguage = 'en';

interface ReflectionPanelProps {
  title: string;
  /** Builds the facts the AI may use, or null when there is not enough data yet. */
  buildFacts: (language: ReflectionLanguage) => ReflectionFacts | null;
  /** Students get a box to write their answer and download it. */
  allowAnswer?: boolean;
  emptyHint: string;
}

/**
 * Discussion questions and a reflection assignment, written by a small local model from the
 * player's own results. The model only phrases facts the app computed; if it is not running, a
 * built-in template is used, and the badge says which one wrote the text.
 */
export function ReflectionPanel({ title, buildFacts, allowAnswer = false, emptyHint }: ReflectionPanelProps) {
  const { game } = useGame();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [result, setResult] = useState<ReflectionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState('');

  useEffect(() => {
    let cancelled = false;
    game.aiStatus().then((value) => !cancelled && setStatus(value)).catch(() => !cancelled && setStatus(null));
    return () => {
      cancelled = true;
    };
  }, [game]);

  const generate = async () => {
    const facts = buildFacts(REFLECTION_LANGUAGE);
    if (!facts) {
      setError(emptyHint);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setResult(await game.reflect(facts));
    } catch {
      setError('Could not reach the class server. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  const asText = (): string => {
    if (!result) return '';
    const parts = [
      title,
      '',
      'Discussion questions',
      ...result.questions.map((question, index) => `${index + 1}. ${question}`),
      '',
      `Reflection assignment: ${result.assignment.title}`,
      result.assignment.prompt,
      ...result.assignment.steps.map((step, index) => `  ${index + 1}) ${step}`),
    ];
    if (allowAnswer && answer.trim()) parts.push('', 'My reflection', answer.trim());
    return parts.join('\n');
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([asText()], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reflection.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Panel title={title}>
      <div className="reflection-bar">
        <Button disabled={loading} onClick={() => void generate()}>
          {loading ? 'Writing…' : result ? 'Write again' : 'Generate'}
        </Button>
      </div>
      <p className="text-caption text-muted">
        {status?.available || result?.source === 'ai'
          ? `Local AI ready (${status?.model ?? result?.model}). It can take up to a minute on a laptop.`
          : 'Local AI not detected: built-in question templates will be used.'}
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {result && (
        <div className="reflection">
          <span className={`tag tag--${result.source}`}>
            {{ ai: `Written by ${result.model}`, mixed: `Partly written by ${result.model}`, template: 'Template' }[result.source]}
          </span>
          <h3 className="text-heading">Discussion questions</h3>
          <ol className="reflection__questions">
            {result.questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
          <h3 className="text-heading">Reflection assignment: {result.assignment.title}</h3>
          <p>{result.assignment.prompt}</p>
          <ol className="reflection__questions">
            {result.assignment.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {allowAnswer && (
            <label className="text-field">
              <span className="text-field__label">Your reflection</span>
              <textarea className="text-field__input" rows={6} value={answer} onChange={(event) => setAnswer(event.target.value)} />
            </label>
          )}
          <div className="reflection-bar">
            <Button variant="secondary" onClick={download}>Download .txt</Button>
            <Button variant="secondary" onClick={() => void navigator.clipboard?.writeText(asText())}>Copy</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
