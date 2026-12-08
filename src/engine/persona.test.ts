import { describe, expect, it } from 'vitest';
import cardsJson from '../data/cards.json';
import { GIVE_UP_PATHS, MAX_GIVE_UPS } from '../data/givingUp';
import { CardPool } from './CardPool';
import { Deck } from './Deck';
import { cardIdsOfPaths, removalGroups, restrictDeck } from './DeckRestriction';
import { AVATARS, AVATAR_IDS, OPTION_LABELS, PERSONA_TEMPLATES, isValidPersona, personaFromOptions, randomPersona, type PersonaOptions } from './Persona';
import { Round } from './Round';
import { SeededRandom } from './SeededRandom';
import type { CardData } from './types';

const cards = CardPool.fromData(cardsJson as unknown as CardData[]).approvedCards();
const ids = (list: { id: string }[]) => list.map((card) => card.id);

describe('personas', () => {
  it('has exactly five distinct, valid characters', () => {
    expect(PERSONA_TEMPLATES).toHaveLength(5);
    expect(new Set(PERSONA_TEMPLATES.map((template) => template.profile.avatar)).size).toBe(5);
    expect(AVATAR_IDS).toHaveLength(5);
    PERSONA_TEMPLATES.forEach((template) => expect(isValidPersona({ ...template.profile })).toBe(true));
  });

  it('gives the hand-written person when the choices describe them exactly', () => {
    PERSONA_TEMPLATES.forEach((template) => expect(personaFromOptions(template.options).id).toBe(template.profile.id));
  });

  it('always honours the choices: age inside the range, a character of that sex, money and flags from the rules', () => {
    const ranges = { '18-24': [18, 24], '25-34': [25, 34], '35-50': [35, 50] } as const;
    let count = 0;
    for (const sex of Object.keys(OPTION_LABELS.sex) as PersonaOptions['sex'][])
      for (const age of Object.keys(OPTION_LABELS.age) as PersonaOptions['age'][])
        for (const education of Object.keys(OPTION_LABELS.education) as PersonaOptions['education'][])
          for (const family of Object.keys(OPTION_LABELS.family) as PersonaOptions['family'][])
            for (const work of Object.keys(OPTION_LABELS.work) as PersonaOptions['work'][]) {
              const options = { sex, age, education, family, work };
              const persona = personaFromOptions(options);
              count += 1;
              expect(persona.age, JSON.stringify(options)).toBeGreaterThanOrEqual(ranges[age][0]);
              expect(persona.age, JSON.stringify(options)).toBeLessThanOrEqual(ranges[age][1]);
              expect(AVATARS[persona.avatar].sex).toBe(sex);
              expect(isValidPersona(persona)).toBe(true);
              expect(Boolean(persona.flags.hasChild)).toBe(family === 'kids');
              expect(Boolean(persona.flags.married)).toBe(family === 'partner');
              expect(Boolean(persona.flags.employed)).toBe(work === 'employed');
              expect(Boolean(persona.flags.ownsBusiness)).toBe(work === 'selfemployed');
            }
    expect(count).toBe(2 * 3 * 2 * 3 * 4);
  });

  it('picks the character whose age fits (a 45-year-old woman is Linda, a 20-year-old is Maya)', () => {
    const base = { education: 'college', family: 'none', work: 'employed' } as const;
    expect(personaFromOptions({ ...base, sex: 'female', age: '35-50' }).avatar).toBe('linda');
    expect(personaFromOptions({ ...base, sex: 'female', age: '18-24' }).avatar).toBe('maya');
    expect(personaFromOptions({ ...base, sex: 'male', age: '18-24' }).avatar).toBe('josh');
  });

  it('builds valid one-off personas from rules for any random draw', () => {
    const rng = new SeededRandom(7);
    for (let i = 0; i < 300; i += 1) {
      const persona = randomPersona(() => rng.nextFloat());
      expect(isValidPersona(persona), JSON.stringify(persona)).toBe(true);
      expect(persona.generated).toBe(true);
      expect(AVATARS[persona.avatar].sex).toBe(persona.avatar === 'omar' || persona.avatar === 'josh' ? 'male' : 'female');
      expect(persona.startingWealth % 500).toBe(0);
    }
  });

  it('refuses personas outside the allowed bounds', () => {
    const good = { ...PERSONA_TEMPLATES[0].profile };
    expect(isValidPersona({ ...good, startingWealth: 1_000_000 })).toBe(false);
    expect(isValidPersona({ ...good, startingWealth: -5 })).toBe(false);
    expect(isValidPersona({ ...good, avatar: 'dragon' })).toBe(false);
    expect(isValidPersona({ ...good, flags: { millionaire: true } })).toBe(false);
    expect(isValidPersona({ ...good, name: '' })).toBe(false);
    expect(isValidPersona(null)).toBe(false);
  });
});

describe('giving things up (deck restriction)', () => {
  it('keeps the whole deck when nothing is given up', () => {
    const result = restrictDeck(cards, new Set(), {});
    expect(result.cards).toHaveLength(cards.length);
    expect(result.cascaded).toHaveLength(0);
  });

  it('every path card id exists in the deck', () => {
    const known = new Set(ids(cards));
    GIVE_UP_PATHS.forEach((path) => path.cardIds.forEach((id) => expect(known.has(id), id).toBe(true)));
  });

  it('removes cards that only existed because of the given-up path', () => {
    const noLoans = restrictDeck(cards, cardIdsOfPaths(['avoid-loans']), {});
    expect(ids(noLoans.cascaded).sort()).toEqual(['family_cover_loans', 'wealth_loan_forgiveness']);

    const noCollege = restrictDeck(cards, cardIdsOfPaths(['skip-college']), {});
    expect(ids(noCollege.cascaded)).toEqual(expect.arrayContaining(['edu_grad_school', 'family_cover_loans', 'wealth_loan_forgiveness']));

    const noMarriage = restrictDeck(cards, cardIdsOfPaths(['stay-single']), {});
    expect(ids(noMarriage.cascaded)).toEqual(['wealth_divorce']);
  });

  it('keeps job-dependent cards while any other job source is left, and drops them when none is', () => {
    const noRegularJob = restrictDeck(cards, cardIdsOfPaths(['no-regular-job']), {});
    expect(ids(noRegularJob.cards)).toContain('career_promotion'); // a STEM degree still leads to a job

    const noJobAtAll = restrictDeck(cards, cardIdsOfPaths(['no-regular-job', 'skip-college']), {});
    expect(ids(noJobAtAll.cascaded)).toEqual(expect.arrayContaining(['career_promotion', 'career_unemployment', 'career_downsizing']));

    // A persona who already has a job keeps those cards, whatever they give up.
    const employed = restrictDeck(cards, cardIdsOfPaths(['no-regular-job', 'skip-college']), { employed: true });
    expect(ids(employed.cards)).toContain('career_promotion');
  });

  it('never leaves a student without a card, for every persona and every allowed choice', () => {
    const combos: string[][] = [[]];
    const all = GIVE_UP_PATHS.map((path) => path.id);
    for (let a = 0; a < all.length; a += 1) {
      combos.push([all[a]]);
      for (let b = a + 1; b < all.length; b += 1) {
        combos.push([all[a], all[b]]);
        for (let c = b + 1; c < all.length; c += 1) combos.push([all[a], all[b], all[c]]);
      }
    }
    expect(Math.max(...combos.map((combo) => combo.length))).toBe(MAX_GIVE_UPS);
    for (const template of PERSONA_TEMPLATES) {
      for (const combo of combos) {
        const deck = new Deck(restrictDeck(cards, cardIdsOfPaths(combo), template.profile.flags).cards);
        for (const seed of [1, 2, 3]) {
          const round = new Round({
            roundNumber: 3,
            startingWealth: template.profile.startingWealth,
            totalTurns: 8,
            deck,
            rng: new SeededRandom(seed),
            initialFlags: template.profile.flags,
          });
          expect(() => round.autoPlay(), `${template.profile.id} ${combo.join('+')}`).not.toThrow();
        }
      }
    }
  });

  it('a given-up card never shows up in the round', () => {
    const removed = cardIdsOfPaths(['skip-college', 'stay-single']);
    const deck = new Deck(restrictDeck(cards, removed, {}).cards);
    for (let seed = 1; seed <= 30; seed += 1) {
      const round = new Round({ roundNumber: 3, startingWealth: 5000, totalTurns: 6, deck, rng: new SeededRandom(seed) });
      round.autoPlay();
      round.log.allEntries().forEach((entry) => expect(removed.has(entry.cardId)).toBe(false));
    }
  });
});

describe('the persona sets the starting point, only give-ups remove cards', () => {
  const marriageAndChild = ['family_wedding_help', 'wealth_marry_debt', 'wealth_marry_savings', 'wealth_child_costs'];
  const single = personaFromOptions({ sex: 'female', age: '25-34', education: 'highschool', family: 'none', work: 'employed' });

  it('a persona with no partner and no kids still has marriage and child cards when nothing is given up', () => {
    expect(single.family).toBe('none');
    const result = restrictDeck(cards, new Set(), single.flags);
    expect(result.chosen).toHaveLength(0);
    expect(result.cascaded).toHaveLength(0);
    expect(result.cards.map((card) => card.id)).toEqual(expect.arrayContaining(marriageAndChild));
  });

  it('those cards leave only when the player gives up "Do not marry" and "Do not have a child"', () => {
    const result = restrictDeck(cards, cardIdsOfPaths(['stay-single', 'no-children']), single.flags);
    expect(result.chosen.map((card) => card.id).sort()).toEqual([...marriageAndChild].sort());
    expect(result.cards.map((card) => card.id)).not.toContain('wealth_child_costs');
  });

  it('explains every removed card: which path, or what it was waiting for', () => {
    const result = restrictDeck(cards, cardIdsOfPaths(['skip-college', 'stay-single']), {});
    const groups = removalGroups(result, ['skip-college', 'stay-single']);
    expect(groups.filter((group) => group.kind === 'chosen').map((group) => group.key)).toEqual(['path-skip-college', 'path-stay-single']);
    const cascadedIds = groups.filter((group) => group.kind === 'cascaded').flatMap((group) => group.cards.map((card) => card.id));
    expect(cascadedIds.sort()).toEqual(result.cascaded.map((card) => card.id).sort());
    expect(groups.find((group) => group.key === 'need-hasDegree')?.heading).toBe('Needed a degree');
    const total = groups.reduce((sum, group) => sum + group.cards.length, 0);
    expect(total).toBe(result.chosen.length + result.cascaded.length);
  });
});
