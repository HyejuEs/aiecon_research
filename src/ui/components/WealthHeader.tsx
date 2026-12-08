import { formatMoney } from '../../shared/format';

interface WealthHeaderProps {
  wealth: number;
  startingWealth: number;
}

/** Large "current wealth" readout shown at the top of the play screen. */
export function WealthHeader({ wealth, startingWealth }: WealthHeaderProps) {
  return (
    <div className="wealth-header">
      <span className="text-caption text-muted">Your wealth</span>
      <span className="text-display-xl">{formatMoney(wealth)}</span>
      <span className="text-caption text-muted">Started with {formatMoney(startingWealth)}</span>
    </div>
  );
}
