import type { FlagMap, FlagName } from './types';

/**
 * Personas for Round 3: who the student "is" in the game. A persona is decided by RULES, never by
 * the AI. It sets the starting money and the life-status flags the card rules already understand
 * (employed, hasChild, ...), so a persona changes which cards can come up. The AI only writes the
 * background story on top (see server/reflection.ts).
 *
 * There are exactly five visual characters. The student's choices (sex, age, education, family,
 * work) are always honoured: the persona's age sits inside the chosen age range, the character is the
 * one of that sex whose age fits best, and the money and flags follow from the other choices.
 * "Surprise me" does the same with random choices.
 */

export const AVATAR_IDS = ['jessica', 'josh', 'maya', 'omar', 'linda'] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

export type Sex = 'female' | 'male';
export type AgeBand = '18-24' | '25-34' | '35-50';
export type Education = 'highschool' | 'college';
export type Family = 'none' | 'kids' | 'partner';
export type Work = 'student' | 'employed' | 'selfemployed' | 'between';

/** The choices a student makes when building a persona. */
export interface PersonaOptions {
  sex: Sex;
  age: AgeBand;
  education: Education;
  family: Family;
  work: Work;
}

export interface PersonaProfile {
  id: string;
  avatar: AvatarId;
  name: string;
  age: number;
  /** One line under the name, e.g. "Works for an employer, raising kids". */
  headline: string;
  /** Plain facts, used for the story and shown on the card. */
  facts: string[];
  /** Family situation chosen for the persona. 'none' means no partner and no kids. */
  family: Family;
  startingWealth: number;
  flags: FlagMap;
  /** True for a "Surprise me" persona, false for one built from the student's own choices. */
  generated: boolean;
}

export const OPTION_LABELS = {
  sex: { female: 'Female', male: 'Male' } as Record<Sex, string>,
  age: { '18-24': '18 to 24', '25-34': '25 to 34', '35-50': '35 to 50' } as Record<AgeBand, string>,
  education: { highschool: 'High school diploma', college: 'College (in progress or finished)' } as Record<Education, string>,
  family: { none: 'No partner, no kids', kids: 'Raising kids', partner: 'Married or partnered' } as Record<Family, string>,
  work: {
    student: 'Studying',
    employed: 'Working for an employer',
    selfemployed: 'Running my own small business',
    between: 'Between jobs',
  } as Record<Work, string>,
};

/** The five characters: who they look like, and the names they can have. */
export const AVATARS: Record<AvatarId, { sex: Sex; age: number; names: readonly string[] }> = {
  jessica: { sex: 'female', age: 30, names: ['Jessica', 'Keisha', 'Dana'] },
  josh: { sex: 'male', age: 22, names: ['Josh', 'Ben', 'Luis'] },
  maya: { sex: 'female', age: 20, names: ['Maya', 'Priya', 'Zoe'] },
  omar: { sex: 'male', age: 34, names: ['Omar', 'Marcus', 'Tariq'] },
  linda: { sex: 'female', age: 45, names: ['Linda', 'Rosa', 'Carol'] },
};

const AGE_RANGE: Record<AgeBand, [number, number]> = { '18-24': [18, 24], '25-34': [25, 34], '35-50': [35, 50] };
const BASE_WEALTH: Record<AgeBand, number> = { '18-24': 3000, '25-34': 8000, '35-50': 18000 };
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const pick = <T,>(items: readonly T[], random: () => number): T => items[Math.floor(random() * items.length)];

/** Of the characters with this sex, the one whose age is closest to `age`. */
export function closestAvatar(sex: Sex, age: number): AvatarId {
  const candidates = AVATAR_IDS.filter((id) => AVATARS[id].sex === sex);
  return candidates.reduce((best, id) => (Math.abs(AVATARS[id].age - age) < Math.abs(AVATARS[best].age - age) ? id : best));
}

/** The five hand-written personas: exactly these choices give exactly these people. */
const TEMPLATES: readonly { options: PersonaOptions; profile: PersonaProfile }[] = [
  {
    options: { sex: 'female', age: '25-34', education: 'highschool', family: 'kids', work: 'employed' },
    profile: {
      id: 'jessica', avatar: 'jessica', family: 'kids', name: 'Jessica', age: 30,
      headline: 'Full-time worker, two kids',
      facts: ['has two kids', 'has a high school diploma', 'works full time at minimum wage', 'has limited childcare and unreliable transportation'],
      startingWealth: 2000, flags: { employed: true, hasChild: true }, generated: false,
    },
  },
  {
    options: { sex: 'male', age: '18-24', education: 'college', family: 'none', work: 'employed' },
    profile: {
      id: 'josh', avatar: 'josh', family: 'none', name: 'Josh', age: 22,
      headline: 'Recent graduate, first job',
      facts: ['just graduated college with a bachelor\'s degree', 'has no kids', 'earns about $50,000 a year'],
      startingWealth: 15000, flags: { hasDegree: true, employed: true }, generated: false,
    },
  },
  {
    options: { sex: 'female', age: '18-24', education: 'college', family: 'none', work: 'student' },
    profile: {
      id: 'maya', avatar: 'maya', family: 'none', name: 'Maya', age: 20,
      headline: 'College student with loans',
      facts: ['is studying full time', 'pays for school with student loans', 'works a few hours a week'],
      startingWealth: 5000, flags: { hasLoans: true }, generated: false,
    },
  },
  {
    options: { sex: 'male', age: '25-34', education: 'highschool', family: 'none', work: 'selfemployed' },
    profile: {
      id: 'omar', avatar: 'omar', family: 'none', name: 'Omar', age: 34,
      headline: 'Runs a small business',
      facts: ['has a high school diploma', 'runs a small business', 'lives alone and covers every bill himself'],
      startingWealth: 10000, flags: { ownsBusiness: true }, generated: false,
    },
  },
  {
    options: { sex: 'female', age: '35-50', education: 'college', family: 'partner', work: 'employed' },
    profile: {
      id: 'linda', avatar: 'linda', family: 'partner', name: 'Linda', age: 45,
      headline: 'Homeowner supporting her parents',
      facts: ['is married', 'owns a home', 'works full time', 'helps support her aging parents'],
      startingWealth: 25000, flags: { married: true, ownsHome: true, employed: true }, generated: false,
    },
  },
];

const sameOptions = (a: PersonaOptions, b: PersonaOptions): boolean =>
  a.sex === b.sex && a.age === b.age && a.education === b.education && a.family === b.family && a.work === b.work;

/** Money, life-status flags and facts that follow from the choices. `random` only adds a little variety. */
function buildProfile(options: PersonaOptions, age: number, name: string, random: () => number, generated: boolean): PersonaProfile {
  const flags: FlagMap = {};
  if (options.work === 'employed') flags.employed = true;
  if (options.work === 'selfemployed') flags.ownsBusiness = true;
  if (options.education === 'college') {
    if (options.work === 'student') flags.hasLoans = true;
    else flags.hasDegree = true;
  }
  if (options.family === 'kids') flags.hasChild = true;
  if (options.family === 'partner') {
    flags.married = true;
    if (age >= 35 && random() < 0.5) flags.ownsHome = true;
  }

  let wealth = BASE_WEALTH[options.age];
  wealth += options.education === 'college' && options.work !== 'student' ? 4000 : 0;
  wealth += { student: -1000, employed: 3000, selfemployed: 1000, between: -2000 }[options.work];
  wealth -= options.family === 'kids' ? 2000 : 0;
  wealth += Math.floor(random() * 5) * 500;
  const startingWealth = clamp(Math.round(wealth / 500) * 500, 1000, 40000);

  const facts = [
    options.education === 'college' ? (options.work === 'student' ? 'is studying at college' : "has a bachelor's degree") : 'has a high school diploma',
    { student: 'works a few hours a week', employed: 'works for an employer', selfemployed: 'runs a small business', between: 'is between jobs' }[options.work],
    { none: 'lives without a partner or kids', kids: 'is raising kids', partner: 'is married or partnered' }[options.family],
  ];
  if (flags.ownsHome) facts.push('owns a home');

  return {
    id: `${generated ? 'random' : 'built'}-${options.sex}-${age}-${startingWealth}`,
    avatar: closestAvatar(options.sex, age),
    name,
    age,
    headline: `${OPTION_LABELS.work[options.work]}, ${OPTION_LABELS.family[options.family].toLowerCase()}`,
    facts,
    family: options.family,
    startingWealth,
    flags,
    generated,
  };
}

/**
 * The student's choices -> a persona that matches them. The five hand-written people are returned when the
 * choices describe them exactly; any other mix gets a persona built by the same rules, with an age inside
 * the chosen range and the character of that sex whose age fits best.
 */
export function personaFromOptions(options: PersonaOptions): PersonaProfile {
  const template = TEMPLATES.find((candidate) => sameOptions(candidate.options, options));
  if (template) return { ...template.profile };
  const [low, high] = AGE_RANGE[options.age];
  const age = Math.round(clamp(AVATARS[closestAvatar(options.sex, (low + high) / 2)].age, low, high));
  const avatar = closestAvatar(options.sex, age);
  return buildProfile(options, age, AVATARS[avatar].names[0], () => 0, false);
}

/** "Surprise me": random choices, a random age inside the range, and a random name for the matching character. */
export function randomPersona(random: () => number = Math.random): PersonaProfile {
  const options: PersonaOptions = {
    sex: pick(['female', 'male'] as const, random),
    age: pick(['18-24', '25-34', '35-50'] as const, random),
    education: pick(['highschool', 'college'] as const, random),
    family: pick(['none', 'kids', 'partner'] as const, random),
    work: pick(['student', 'employed', 'selfemployed', 'between'] as const, random),
  };
  if (options.work === 'student') options.education = 'college';
  if (options.work === 'student' && options.age === '35-50') options.work = 'employed';
  const [low, high] = AGE_RANGE[options.age];
  const age = low + Math.floor(random() * (high - low + 1));
  const avatar = closestAvatar(options.sex, age);
  return buildProfile(options, age, pick(AVATARS[avatar].names, random), random, true);
}

const FLAG_NAMES: readonly FlagName[] = ['employed', 'married', 'ownsHome', 'hasDegree', 'hasLoans', 'ownsBusiness', 'hasChild', 'hadAccident'];

/** The server only accepts personas inside these bounds, so a hand-made request cannot hand out free money. */
export function isValidPersona(value: unknown): value is PersonaProfile {
  if (typeof value !== 'object' || value === null) return false;
  const persona = value as Record<string, unknown>;
  const flags = persona.flags as Record<string, unknown> | undefined;
  return (
    typeof persona.id === 'string' && persona.id.length <= 40 &&
    typeof persona.name === 'string' && persona.name.trim().length > 0 && persona.name.length <= 30 &&
    typeof persona.headline === 'string' && persona.headline.length <= 120 &&
    (persona.family === 'none' || persona.family === 'kids' || persona.family === 'partner') &&
    typeof persona.generated === 'boolean' &&
    (AVATAR_IDS as readonly unknown[]).includes(persona.avatar) &&
    Number.isInteger(persona.age) && (persona.age as number) >= 16 && (persona.age as number) <= 70 &&
    Number.isInteger(persona.startingWealth) && (persona.startingWealth as number) >= 0 && (persona.startingWealth as number) <= 40000 &&
    Array.isArray(persona.facts) && persona.facts.length <= 8 && persona.facts.every((fact) => typeof fact === 'string' && fact.length <= 120) &&
    typeof flags === 'object' && flags !== null &&
    Object.entries(flags).every(([name, flag]) => (FLAG_NAMES as readonly string[]).includes(name) && typeof flag === 'boolean')
  );
}

/** The five hand-written personas, for tests and for showing the cast. */
export const PERSONA_TEMPLATES = TEMPLATES;
