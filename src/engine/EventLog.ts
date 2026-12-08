import type { LogEntry } from './types';

/**
 * Append-only record of everything that happened in a round.
 * Charts, tables, summaries (and later AI features) are all computed from this log,
 * so it is the single source of truth for what a player experienced.
 */
export class EventLog {
  private entries: LogEntry[] = [];

  append(entry: LogEntry): void {
    this.entries.push(entry);
  }

  /** Marks the most recent entry as discarded (the player redrew). */
  markLastDiscarded(): LogEntry {
    const last = this.entries[this.entries.length - 1];
    if (!last) throw new Error('EventLog is empty; nothing to discard.');
    const discarded: LogEntry = { ...last, discarded: true };
    this.entries[this.entries.length - 1] = discarded;
    return discarded;
  }

  /** Entries that count toward the result (discarded cards are excluded). */
  activeEntries(): LogEntry[] {
    return this.entries.filter((entry) => !entry.discarded);
  }

  /** The kept entry for a turn, or null if the turn has not been played yet. */
  entryForTurn(turn: number): LogEntry | null {
    return this.activeEntries().find((entry) => entry.turn === turn) ?? null;
  }

  /** Every entry including discarded ones, e.g. for later analysis. */
  allEntries(): readonly LogEntry[] {
    return this.entries;
  }

  /** Wealth after each completed turn, starting with the starting wealth: [start, T1, T2, ...]. */
  trajectory(startingWealth: number): number[] {
    const sorted = [...this.activeEntries()].sort((a, b) => a.turn - b.turn);
    return [startingWealth, ...sorted.map((entry) => entry.wealthAfter)];
  }
}
