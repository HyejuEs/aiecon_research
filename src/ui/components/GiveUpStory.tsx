import { GIVE_UP_PATHS } from '../../data/givingUp';
import { removalGroups, type RestrictedDeck } from '../../engine/DeckRestriction';

interface GiveUpStoryProps {
  /** Path ids the student gave up. */
  paths: readonly string[];
  /** What giving them up did to the deck. */
  preview: RestrictedDeck;
}

/**
 * What giving things up did: the tiles of what was given up appear one after another, then a short
 * count, and a toggle opens the full list of removed cards grouped by the reason they left.
 */
export function GiveUpStory({ paths, preview }: GiveUpStoryProps) {
  if (paths.length === 0) return <p className="text-body-sm">Nothing given up: every path stayed open.</p>;
  const tiles = paths.map((id) => GIVE_UP_PATHS.find((path) => path.id === id)).filter((path) => path !== undefined);
  const groups = removalGroups(preview, paths);
  const tilesEnd = tiles.length * 0.3;
  return (
    <div className="giveup-story">
      <div className="giveup-story__tiles">
        {tiles.map((path, index) => (
          <div key={path.id} className="giveup-tile" style={{ ['--d' as string]: index * 0.3 }}>
            <span className="giveup-tile__icon" aria-hidden="true">{path.icon}</span>
            <span className="giveup-tile__title">{path.title}</span>
            <span className="giveup-tile__cross" aria-hidden="true">✕</span>
          </div>
        ))}
      </div>
      <p className="giveup-story__label" style={{ ['--d' as string]: tilesEnd }}>
        {preview.chosen.length} cards left because you chose it
        {preview.cascaded.length > 0 ? `, ${preview.cascaded.length} more because they depended on those` : ''}
      </p>
      <details className="removed-cards">
        <summary>Show the removed cards and why</summary>
        <div className="removed-cards__body">
          {groups.map((group) => (
            <section key={group.key} className={`removed-group removed-group--${group.kind}`}>
              <h4 className="removed-group__heading"><span aria-hidden="true">{group.icon}</span> {group.heading}</h4>
              <p className="text-caption text-muted">{group.reason}</p>
              <ul className="removed-group__cards">
                {group.cards.map((card) => (
                  <li key={card.id}>{card.text}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>
    </div>
  );
}
