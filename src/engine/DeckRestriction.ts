import { GIVE_UP_PATHS } from '../data/givingUp';
import type { Card } from './Card';
import type { FlagMap, FlagName } from './types';

export interface RestrictedDeck {
  /** Cards that can still be drawn. */
  cards: Card[];
  /** Cards the player chose to give up (by path). */
  chosen: Card[];
  /** Cards that disappeared on their own because they needed something that is now gone. */
  cascaded: Card[];
  /** For each cascaded card id: the things it needed that can no longer come true. */
  missing: Record<string, FlagName[]>;
}

/** One group in the "why did these cards leave?" list. */
export interface RemovalGroup {
  key: string;
  icon: string;
  /** What happened, in words: "You gave up: Do not marry" or "Needed a degree". */
  heading: string;
  /** Why these cards are gone, one sentence. */
  reason: string;
  cards: Card[];
  kind: 'chosen' | 'cascaded';
}

/** Plain words for the things a card can depend on. */
export const FLAG_LABELS: Record<FlagName, string> = {
  employed: 'a regular job',
  married: 'being married',
  ownsHome: 'owning a home',
  hasDegree: 'a degree',
  hasLoans: 'student loans',
  ownsBusiness: 'owning a business',
  hasChild: 'having a child',
  hadAccident: 'an accident',
};

/** Card ids covered by the chosen path ids (unknown ids are ignored). */
export function cardIdsOfPaths(pathIds: readonly string[]): Set<string> {
  const ids = new Set<string>();
  for (const id of pathIds) GIVE_UP_PATHS.find((path) => path.id === id)?.cardIds.forEach((cardId) => ids.add(cardId));
  return ids;
}

/**
 * Removes the chosen cards, then keeps removing every card whose "requires" flag can no longer come
 * true: nobody left in the deck sets that flag, and the persona does not start with it.
 * Example: skip college and no card sets `hasDegree` any more, so graduate school is dropped too.
 * The persona alone never removes a card: it only sets where the player starts. Cards leave the deck
 * only because the player gave a path up.
 */
export function restrictDeck(cards: readonly Card[], removedIds: ReadonlySet<string>, initialFlags: FlagMap): RestrictedDeck {
  const chosen = cards.filter((card) => removedIds.has(card.id));
  let remaining = cards.filter((card) => !removedIds.has(card.id));
  const cascaded: Card[] = [];
  const missing: Record<string, FlagName[]> = {};

  for (;;) {
    const reachable = new Set<FlagName>();
    (Object.entries(initialFlags) as [FlagName, boolean][]).forEach(([name, value]) => value && reachable.add(name));
    remaining.forEach((card) => (Object.entries(card.setsFlags) as [FlagName, boolean][]).forEach(([name, value]) => value && reachable.add(name)));

    const stuck = remaining.filter((card) =>
      (Object.entries(card.requires) as [FlagName, boolean][]).some(([name, needed]) => needed && !reachable.has(name)),
    );
    if (stuck.length === 0) break;
    for (const card of stuck) {
      missing[card.id] = (Object.entries(card.requires) as [FlagName, boolean][])
        .filter(([name, needed]) => needed && !reachable.has(name))
        .map(([name]) => name);
    }
    cascaded.push(...stuck);
    remaining = remaining.filter((card) => !stuck.includes(card));
  }
  return { cards: remaining, chosen, cascaded, missing };
}

/**
 * The removed cards sorted by cause: one group per path the player gave up, then one group per thing
 * the other cards were waiting for. Used by the "Show what left and why" toggle.
 */
export function removalGroups(result: RestrictedDeck, pathIds: readonly string[]): RemovalGroup[] {
  const groups: RemovalGroup[] = [];
  const shown = new Set<string>();
  for (const id of pathIds) {
    const path = GIVE_UP_PATHS.find((candidate) => candidate.id === id);
    if (!path) continue;
    const cards = result.chosen.filter((card) => path.cardIds.includes(card.id) && !shown.has(card.id));
    cards.forEach((card) => shown.add(card.id));
    groups.push({
      key: `path-${path.id}`,
      icon: path.icon,
      heading: `You gave up: ${path.title}`,
      reason: 'You chose to say no to this, so its cards are out of your deck.',
      cards,
      kind: 'chosen',
    });
  }
  const byNeed = new Map<FlagName, Card[]>();
  for (const card of result.cascaded) {
    const need = result.missing[card.id]?.[0];
    if (!need) continue;
    byNeed.set(need, [...(byNeed.get(need) ?? []), card]);
  }
  for (const [need, cards] of byNeed) {
    groups.push({
      key: `need-${need}`,
      icon: '↳',
      heading: `Needed ${FLAG_LABELS[need]}`,
      reason: `These cards only make sense if you have ${FLAG_LABELS[need]}, and nothing in your deck can give it to you any more.`,
      cards,
      kind: 'cascaded',
    });
  }
  return groups.filter((group) => group.cards.length > 0);
}
