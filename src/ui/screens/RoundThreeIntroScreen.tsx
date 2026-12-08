import { useState } from 'react';
import { GIVE_UP_PATHS, MAX_GIVE_UPS } from '../../data/givingUp';
import {
  OPTION_LABELS,
  personaFromOptions,
  randomPersona,
  type AgeBand,
  type Education,
  type Family,
  type PersonaOptions,
  type PersonaProfile,
  type Sex,
  type Work,
} from '../../engine/Persona';
import { ApiError } from '../../net/SessionApi';
import { useGame } from '../GameContext';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { GiveUpStory } from '../components/GiveUpStory';
import { Guide } from '../components/Guide';
import { Page } from '../components/Page';
import { Panel } from '../components/Panel';
import { PersonaCard } from '../components/PersonaCard';

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <label className="text-field">
      <span className="text-field__label">{label}</span>
      <select className="text-field__input" value={value} onChange={(event) => onChange(event.target.value as T)}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>{options[key]}</option>
        ))}
      </select>
    </label>
  );
}

/**
 * Round 3, before the cards: 1) become a persona (pick options, or let the game surprise you),
 * 2) give up to three things (their cards leave your deck, and so do cards that depended on them),
 * 3) start. The persona sets money and life status by rules; the AI only writes the story.
 */
export function RoundThreeIntroScreen() {
  const { game } = useGame();
  const saved = game.roundThreeChoice;
  const [options, setOptions] = useState<PersonaOptions>({ sex: 'female', age: '25-34', education: 'highschool', family: 'none', work: 'employed' });
  const [persona, setPersona] = useState<PersonaProfile | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [paths, setPaths] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const show = (next: PersonaProfile) => setPersona(next);

  if (saved) {
    const preview = game.previewGiveUps(saved.persona, saved.paths);
    return (
      <Page wide topBarRight={game.displayName}>
        <h1 className="text-display-lg">Round 3: {saved.persona.name}</h1>
        <Guide
          character={<Avatar avatar={saved.persona.avatar} size={56} label={saved.persona.name} />}
          message="You are all set. Start when your group is ready."
          steps={['Pick a persona', 'Give things up', 'Play']}
          activeStep={2}
        />
        <PersonaCard persona={saved.persona} />
        <Panel title="What you gave up">
          <GiveUpStory paths={saved.paths} preview={preview} />
        </Panel>
        <Button fullWidth onClick={() => game.beginRoundThree()}>Start Round 3</Button>
      </Page>
    );
  }

  const preview = persona ? game.previewGiveUps(persona, paths) : null;
  const baseline = persona ? game.previewGiveUps(persona, []).cards.length : 0;
  const step = !persona || !confirmed ? 0 : 1;

  const start = async () => {
    if (!persona) return;
    setBusy(true);
    setError('');
    try {
      await game.chooseRoundThree(persona, paths);
      game.beginRoundThree();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not save your choices. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page wide topBarRight={game.displayName}>
      <h1 className="text-display-lg">Round 3: someone else’s life</h1>
      <Guide
        character={persona && confirmed ? <Avatar avatar={persona.avatar} size={56} label={persona.name} /> : undefined}
        mood={step === 1 ? 'wow' : 'happy'}
        steps={['Pick a persona', 'Give things up', 'Play']}
        activeStep={step}
        message={step === 0 ? 'First, who are you this time? Pick a persona or be surprised.' : 'Now choose what you say no to. It also removes the good cards that came with it.'}
      />

      {step === 0 && (
        <>
          <Panel title="Build your persona">
            <div className="stack">
              <div className="select-grid">
                <Select<Sex> label="Sex" value={options.sex} options={OPTION_LABELS.sex} onChange={(sex) => setOptions({ ...options, sex })} />
                <Select<AgeBand> label="Age" value={options.age} options={OPTION_LABELS.age} onChange={(age) => setOptions({ ...options, age })} />
                <Select<Education> label="Education" value={options.education} options={OPTION_LABELS.education} onChange={(education) => setOptions({ ...options, education })} />
                <Select<Family> label="Family" value={options.family} options={OPTION_LABELS.family} onChange={(family) => setOptions({ ...options, family })} />
                <Select<Work> label="Work" value={options.work} options={OPTION_LABELS.work} onChange={(work) => setOptions({ ...options, work })} />
              </div>
              <div className="button-row">
                <Button onClick={() => show(personaFromOptions(options))}>Create my persona</Button>
                <Button variant="secondary" onClick={() => show(randomPersona())}>Surprise me</Button>
              </div>
            </div>
          </Panel>
          {persona && (
            <Panel title={persona.generated ? 'Your surprise persona' : 'Your persona'}>
              <div className="stack">
                <PersonaCard persona={persona} />
                <Button fullWidth onClick={() => setConfirmed(true)}>This is me</Button>
              </div>
            </Panel>
          )}
        </>
      )}

      {step === 1 && persona && preview && (
        <>
          <PersonaCard persona={persona} compact />
          <Panel title={`Give up at most ${MAX_GIVE_UPS} things (${paths.length} chosen)`}>
            <div className="path-list">
              {GIVE_UP_PATHS.map((path) => {
                const on = paths.includes(path.id);
                const blocked = !on && paths.length >= MAX_GIVE_UPS;
                return (
                  <button
                    key={path.id}
                    type="button"
                    className={on ? 'path-card path-card--on' : 'path-card'}
                    aria-pressed={on}
                    disabled={blocked}
                    onClick={() => setPaths(on ? paths.filter((id) => id !== path.id) : [...paths, path.id])}
                  >
                    <span className="path-card__icon" aria-hidden="true">{path.icon}</span>
                    <span className="path-card__title">{path.title}</span>
                    <span className="text-body-sm text-muted">{path.detail}</span>
                    {on && <span className="path-card__badge">Given up</span>}
                  </button>
                );
              })}
            </div>
          </Panel>
          <Panel title="What this does to your deck">
            <GiveUpStory paths={paths} preview={preview} />
            <p className="text-caption text-muted">{preview.cards.length} of {baseline} cards can still come up. Painful surprises (accidents, medical bills, layoffs) always stay. Your persona only sets where you start: a card leaves only when you give up the path it belongs to.</p>
          </Panel>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="button-row">
            <Button variant="secondary" onClick={() => setConfirmed(false)}>Change persona</Button>
            <Button disabled={busy} onClick={() => void start()}>{busy ? 'Saving…' : 'Start Round 3'}</Button>
          </div>
        </>
      )}
    </Page>
  );
}
