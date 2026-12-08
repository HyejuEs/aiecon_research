import type { PersonaProfile } from './Persona';
import type { LogEntry } from './types';

const money = (value: number): string => `$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;

/** A stable pick from a list, so the same card always gets the same sentence for the same persona. */
function choose<T>(items: readonly T[], key: string): T {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return items[hash % items.length];
}

/**
 * One or two plain sentences that tie the drawn card to who the persona is. Written by rules from the
 * persona's money and life status, so it appears instantly with the card (a model on a laptop needs
 * far longer than drawing a card takes, so it is deliberately not used here).
 */
export function personaLine(persona: PersonaProfile, entry: LogEntry): string {
  const name = persona.name;
  const flags = persona.flags;
  const change = entry.wealthAfter - entry.wealthBefore;
  const amount = money(change);
  const key = `${persona.id}:${entry.cardId}`;

  if (change === 0) {
    return `This one does not change ${name}'s money this turn, but it changes what is possible next.`;
  }

  if (change < 0) {
    const first =
      entry.wealthBefore < Math.abs(change)
        ? `${name} only has ${money(Math.max(0, entry.wealthBefore))} set aside, so ${amount} means borrowing or going without.`
        : `${name} can cover the ${amount}, but it eats into what was set aside.`;
    const extras: string[] = [];
    if (flags.hasChild) extras.push(`${name}'s kids still need care while this gets sorted out.`);
    if (flags.employed && entry.category === 'health') extras.push(`Taking time off work to deal with it is not easy for ${name}.`);
    if (flags.employed && entry.category === 'career') extras.push(`Work is ${name}'s main income, so this shakes everything else.`);
    if (flags.ownsBusiness && entry.category === 'career') extras.push(`Every dollar here comes out of the business too.`);
    if (flags.hasLoans) extras.push(`The loan payments do not pause for this.`);
    if (flags.ownsHome && entry.category === 'health') extras.push(`The house is both a safety net and a bill that keeps coming.`);
    extras.push(`There is nobody to hand this to, so ${name} deals with it directly.`, `${name} has to decide what to put off to make room for it.`);
    return `${first} ${choose(extras, key)}`;
  }

  const first = entry.wealthBefore < 3000
    ? `${name} did not have much of a cushion, so ${amount} matters a lot.`
    : `${name} did not expect ${amount}, and it gives some breathing room.`;
  const extras: string[] = [];
  if (flags.hasLoans) extras.push(`Part of it may go straight to the loan.`);
  if (flags.hasChild) extras.push(`It helps with the kids' costs.`);
  if (flags.ownsBusiness) extras.push(`${name} can put some of it back into the business.`);
  extras.push(`It will not fix everything, but it is a good turn for ${name}.`, `${name} is careful about how to use it.`);
  return `${first} ${choose(extras, key)}`;
}
