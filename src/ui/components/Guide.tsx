import type { ReactNode } from 'react';
import { Penny } from './Penny';

interface GuideProps {
  /** One short sentence for what to do right now. */
  message: string;
  /** Optional steps shown as a row of numbered dots, e.g. ['Draw', 'Read', 'Next']. */
  steps?: readonly string[];
  /** Which step (0-based) is the current one. */
  activeStep?: number;
  mood?: 'happy' | 'wow';
  /** Who is talking. Penny by default; in Round 3 it is the student's persona. */
  character?: ReactNode;
}

/** Penny with a speech bubble: the screen explains itself in one line and a few steps. */
export function Guide({ message, steps, activeStep = 0, mood = 'happy', character }: GuideProps) {
  return (
    <div className="guide" role="note">
      {character ?? <Penny mood={mood} />}
      <div className="guide__bubble" key={message}>
        <p className="guide__message">{message}</p>
        {steps && (
          <ol className="guide__steps" aria-label="Steps">
            {steps.map((step, index) => (
              <li
                key={step}
                className={index === activeStep ? 'guide__step guide__step--now' : index < activeStep ? 'guide__step guide__step--done' : 'guide__step'}
                aria-current={index === activeStep ? 'step' : undefined}
              >
                <span className="guide__dot">{index < activeStep ? '✓' : index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
