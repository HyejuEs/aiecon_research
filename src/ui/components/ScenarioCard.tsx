import type { LogEntry } from '../../engine/types';
import { formatSignedMoney } from '../../shared/format';
import { CATEGORY_LABELS, LENS_LABELS } from '../viewmodels/categoryLabels';

/** Flashcard-style card: category-colored header, scenario text, and a lens/amount footer. */
export function ScenarioCard({ entry }: { entry: LogEntry }) {
  return (
    <article className="scenario-card" data-category={entry.category}>
      <header className="scenario-card__header">
        <span>{CATEGORY_LABELS[entry.category]}</span>
        {entry.startsOngoing && <span className="scenario-card__ribbon">↻ Lasts all round</span>}
      </header>
      <p className="scenario-card__text">{entry.cardText}</p>
      <footer className="scenario-card__footer">
        <span className="scenario-card__lens">{LENS_LABELS[entry.lens]}</span>
        <span className="scenario-card__amount">
          {entry.isSimpleEffect ? formatSignedMoney(entry.cardChange) : entry.effectLabel}
        </span>
      </footer>
    </article>
  );
}
