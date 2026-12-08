/**
 * Money formatting helpers shared by the engine (effect descriptions) and the UI.
 * They live in `shared/` so neither layer has to import from the other.
 */

/** Typographic minus sign used instead of a hyphen so negative amounts line up with plus signs. */
const MINUS_SIGN = '−';

function groupDigits(amount: number): string {
  return Math.abs(Math.round(amount)).toLocaleString('en-US');
}

/** Formats a dollar amount: 25000 -> "$25,000", -10000 -> "−$10,000". */
export function formatMoney(amount: number): string {
  const sign = Math.round(amount) < 0 ? MINUS_SIGN : '';
  return `${sign}$${groupDigits(amount)}`;
}

/** Formats a change with an explicit sign: 15000 -> "+$15,000", -5000 -> "−$5,000", 0 -> "$0". */
export function formatSignedMoney(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded === 0) return '$0';
  return `${rounded < 0 ? MINUS_SIGN : '+'}$${groupDigits(rounded)}`;
}

/** Compact axis label: 10000 -> "$10k", 0 -> "$0", -10000 -> "−$10k". */
export function formatAxisMoney(amount: number): string {
  if (amount === 0) return '$0';
  const sign = amount < 0 ? MINUS_SIGN : '';
  return `${sign}$${Math.abs(amount) / 1000}k`;
}
