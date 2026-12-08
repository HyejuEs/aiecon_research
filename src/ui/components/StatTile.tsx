interface StatTileProps {
  label: string;
  value: string;
  /** Optional tone for the number. */
  tone?: 'default' | 'positive' | 'negative';
}

/** Small "label over big number" box used on the results screens. */
export function StatTile({ label, value, tone = 'default' }: StatTileProps) {
  return (
    <div className="stat-tile">
      <span className="stat-tile__label">{label}</span>
      <span className={`stat-tile__value stat-tile__value--${tone}`}>{value}</span>
    </div>
  );
}
