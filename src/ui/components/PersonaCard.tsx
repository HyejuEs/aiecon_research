import type { PersonaProfile } from '../../engine/Persona';
import { formatMoney } from '../../shared/format';
import { Avatar } from './Avatar';

/** Who the student is in Round 3: character, one-line summary, facts and starting money. */
export function PersonaCard({ persona, compact = false }: { persona: PersonaProfile; compact?: boolean }) {
  return (
    <article className={compact ? 'persona-card persona-card--compact' : 'persona-card'}>
      <Avatar avatar={persona.avatar} size={compact ? 56 : 96} label={`${persona.name}, ${persona.headline}`} />
      <div className="persona-card__body">
        <h3 className="persona-card__name">{persona.name}, {persona.age}</h3>
        <p className="persona-card__headline">{persona.headline}</p>
        {!compact && (
          <ul className="persona-card__facts">
            {persona.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}
        <p className="persona-card__money">Starts with <strong>{formatMoney(persona.startingWealth)}</strong></p>
      </div>
    </article>
  );
}
