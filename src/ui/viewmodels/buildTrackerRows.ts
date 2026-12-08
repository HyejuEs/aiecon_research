import type { Round } from '../../engine/Round';
import { formatMoney, formatSignedMoney } from '../../shared/format';

/** One display row of the Wealth Tracker table (Turn, Life Event Summary, Change, Cumulative Wealth). */
export interface TrackerRow {
  turn: number;
  summary: string;
  changeText: string;
  changeSign: 'positive' | 'negative' | 'neutral';
  cumulativeText: string;
  /** Earlier round-wide cards that paid out this turn, e.g. "↻ +$5,000". Empty when none. */
  ongoingText: string;
  ongoingTitle: string;
  /** True for turns that have not been played yet (shown as placeholders). */
  isEmpty: boolean;
}

/**
 * View model: turns a Round's event log into table rows.
 * Keeping this out of the component makes the table logic easy to test and change.
 */
export function buildTrackerRows(round: Round): TrackerRow[] {
  const rows: TrackerRow[] = [];
  for (let turn = 1; turn <= round.totalTurns; turn += 1) {
    const entry = round.log.entryForTurn(turn);
    if (!entry) {
      rows.push({ turn, summary: '—', changeText: '—', changeSign: 'neutral', cumulativeText: '—', ongoingText: '', ongoingTitle: '', isEmpty: true });
      continue;
    }
    const change = entry.wealthAfter - entry.wealthBefore;
    rows.push({
      turn,
      summary: entry.cardText,
      changeText: formatSignedMoney(change),
      changeSign: change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral',
      cumulativeText: formatMoney(entry.wealthAfter),
      ongoingText: entry.ongoing.length > 0 ? `↻ ${formatSignedMoney(entry.ongoingChange)}` : '',
      ongoingTitle: entry.ongoing.map((item) => `${item.cardText} (${formatSignedMoney(item.amount)})`).join(' · '),
      isEmpty: false,
    });
  }
  return rows;
}
