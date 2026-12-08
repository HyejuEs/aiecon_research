import type { CategoryId, Lens } from '../../engine/types';

/** Display names. Colors live in tokens.css and are selected through the data-category attribute. */
export const CATEGORY_LABELS: Record<CategoryId, string> = {
  education: 'Education',
  career: 'Career',
  family: 'Family',
  health: 'Health',
  wealth: 'Wealth',
};

export const CATEGORY_ORDER: readonly CategoryId[] = ['education', 'career', 'family', 'health', 'wealth'];

export const LENS_LABELS: Record<Lens, string> = {
  opportunity: 'Opportunity',
  disruption: 'Disruption',
  support: 'Support',
};
