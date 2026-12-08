import type { CategoryId } from '../../engine/types';
import { CATEGORY_LABELS } from '../viewmodels/categoryLabels';

/** Colored category label. The color comes from CSS via the data-category attribute. */
export function CategoryChip({ category }: { category: CategoryId }) {
  return (
    <span className="category-chip" data-category={category}>
      {CATEGORY_LABELS[category]}
    </span>
  );
}
