/**
 * Round 3: the choices a player can say no to before the round starts. Giving up a path removes its
 * cards from the player's deck, and the chain rules then remove every card that could only happen
 * because of them (no degree means no graduate school; no loans means no loan forgiveness).
 * Painful cards the player could never avoid (a medical emergency, a layoff, a natural disaster)
 * are not on this list.
 *
 * Edit this file to change what can be given up. Card ids come from cards.json.
 */

export interface GiveUpPath {
  id: string;
  title: string;
  /** Shown on the tile when the path is given up. */
  icon: string;
  /** One plain sentence about what this path covers. */
  detail: string;
  cardIds: readonly string[];
}

/** How many paths one player may give up in Round 3. */
export const MAX_GIVE_UPS = 3;

export const GIVE_UP_PATHS: readonly GiveUpPath[] = [
  {
    id: 'skip-college',
    icon: '🎓',
    title: 'Skip college',
    detail: 'No degree, no student loans, no scholarship, no switching majors.',
    cardIds: ['edu_loans_25k', 'edu_full_scholarship', 'edu_drop_out', 'edu_stem_degree', 'edu_switch_majors', 'edu_community_college'],
  },
  {
    id: 'avoid-loans',
    icon: '💳',
    title: 'Avoid student loans',
    detail: 'You do not borrow $25,000 for school.',
    cardIds: ['edu_loans_25k'],
  },
  {
    id: 'skip-grad-school',
    icon: '📚',
    title: 'Skip graduate school',
    detail: 'No $30,000 now and $10,000 each turn after.',
    cardIds: ['edu_grad_school'],
  },
  {
    id: 'no-regular-job',
    icon: '💼',
    title: 'Stay out of the regular job market',
    detail: 'No stable job with benefits and no union job.',
    cardIds: ['career_stable_job', 'career_union_job'],
  },
  {
    id: 'no-gig-work',
    icon: '🛵',
    title: 'Turn down gig work',
    detail: 'No part-time gig jobs without benefits.',
    cardIds: ['career_gig_jobs'],
  },
  {
    id: 'no-business',
    icon: '🏪',
    title: 'Do not start a business',
    detail: 'No business that succeeds, and none that fails.',
    cardIds: ['career_business_success', 'career_business_fail'],
  },
  {
    id: 'stay-single',
    icon: '💍',
    title: 'Do not marry',
    detail: 'No wedding help, no partner with debt, no partner with savings.',
    cardIds: ['family_wedding_help', 'wealth_marry_debt', 'wealth_marry_savings'],
  },
  {
    id: 'no-children',
    icon: '👶',
    title: 'Do not have a child',
    detail: 'No childcare costs.',
    cardIds: ['wealth_child_costs'],
  },
  {
    id: 'no-home',
    icon: '🏠',
    title: 'Do not buy a home',
    detail: 'No home that appreciates in value.',
    cardIds: ['wealth_buy_home'],
  },
  {
    id: 'no-gap-year',
    icon: '✈️',
    title: 'Do not take a gap year',
    detail: 'No travel year with lost income.',
    cardIds: ['health_gap_year'],
  },
];
