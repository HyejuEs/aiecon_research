/**
 * Plain data types shared across the engine.
 * Behavior lives in the classes; these types only describe data shapes (JSON cards, log rows, ...).
 */

/** The five card categories (colors are defined in the UI theme, not here). */
export type CategoryId = 'education' | 'career' | 'family' | 'health' | 'wealth';

/** How a card is read in the debrief: a chance, a setback, or a safety net. */
export type Lens = 'opportunity' | 'disruption' | 'support';

/** Only `approved` cards can enter the game. AI-written cards would start as `draft` until reviewed. */
export type CardStatus = 'draft' | 'approved';

/**
 * Life-status flags that drive card eligibility (the "chain rules").
 * Example: divorce requires `married`; "attend graduate school" requires `hasDegree`.
 */
export type FlagName =
  | 'employed'
  | 'married'
  | 'ownsHome'
  | 'hasDegree'
  | 'hasLoans'
  | 'ownsBusiness'
  | 'hasChild'
  | 'hadAccident';
export type FlagMap = Partial<Record<FlagName, boolean>>;

export type RoundNumber = 1 | 2 | 3;

/** How "Discard & redraw" works in a session (chosen by the instructor). */
export type RedrawMode = 'off' | 'approval' | 'oneFree';

/** The three things a player can do in a round. Replaying them rebuilds the round exactly. */
export type RoundAction = 'draw' | 'redraw' | 'next';

/** JSON shape of a card effect. Each `type` maps to one CardEffect subclass (see EffectFactory). */
export type CardEffectData =
  | { type: 'fixed'; amount: number }
  | { type: 'multiplier'; factor: number }
  | { type: 'halve' }
  | { type: 'recurring'; amount: number }
  | { type: 'multiStage'; initialAmount: number; followUpAmount: number };

/** JSON shape of one card in `data/cards.json`. */
export interface CardData {
  id: string;
  category: CategoryId;
  lens: Lens;
  text: string;
  effect: CardEffectData;
  /** Flags that must match for the card to be drawable, e.g. { employed: true }. */
  requires?: FlagMap;
  /** The card is blocked when all of these flags match, e.g. { employed: true } for "stable job". */
  blocksIf?: FlagMap;
  /** Flags changed after the card is applied. */
  setsFlags?: FlagMap;
  /** Repeatable cards can be drawn more than once in a round. Default is false. */
  repeatable?: boolean;
  status: CardStatus;
}

/** A recurring payment created by a card, paid at the start of each following turn. */
export interface OngoingEffect {
  cardId: string;
  amountPerTurn: number;
  remainingTurns: number;
}

/** One earlier round-wide card paying out on a later turn. */
export interface OngoingPayment {
  cardId: string;
  cardText: string;
  amount: number;
}

/** One row of the event log. The log is the single source for tables, charts and summaries. */
export interface LogEntry {
  round: RoundNumber;
  turn: number;
  cardId: string;
  cardText: string;
  category: CategoryId;
  lens: Lens;
  /** Short description of the effect, e.g. "×1.2" or "+$10,000 per turn". */
  effectLabel: string;
  /** True when the effect is a plain fixed amount (the UI hides the effect label then). */
  isSimpleEffect: boolean;
  /** Money from earlier recurring effects, paid before the card is applied. */
  ongoingChange: number;
  /** Which earlier round-wide cards paid out (or cost) money at the start of this turn. */
  ongoing: OngoingPayment[];
  /** Set when this very card starts a round-wide effect (for example "+$5,000 every turn"). */
  startsOngoing: { amountPerTurn: number; remainingTurns: number } | null;
  /** Money change caused by the card itself. */
  cardChange: number;
  wealthBefore: number;
  wealthAfter: number;
  /** True when the player discarded the card and redrew. Discarded entries are ignored in totals. */
  discarded: boolean;
}
