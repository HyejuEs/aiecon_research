import type { Deck } from './Deck';
import { EventLog } from './EventLog';
import { PlayerState } from './PlayerState';
import { NoRedrawPolicy, type RedrawDecision, type RedrawPolicy } from './RedrawPolicy';
import type { SeededRandom } from './SeededRandom';
import type { FlagMap, LogEntry, RoundAction, RoundNumber } from './types';

/** Where a round is in its cycle: waiting for a draw, showing a drawn card, or finished. */
export type RoundPhase = 'awaitingDraw' | 'cardDrawn' | 'complete';

export interface RoundConfig {
  roundNumber: RoundNumber;
  startingWealth: number;
  totalTurns: number;
  deck: Deck;
  rng: SeededRandom;
  /** Rule for Discard & redraw. Defaults to "no redraws". */
  redrawPolicy?: RedrawPolicy;
  /** Life-status flags the player already has at the start (for example from a persona). */
  initialFlags?: FlagMap;
}

/**
 * One round (for example 4 turns) for one player.
 *
 * Turn cycle: drawCard() -> [discardAndRedraw()]* -> advance().
 * Every action is recorded, so a round can be rebuilt exactly with `replay()` (same seed, same actions).
 * Calculation order inside a draw (Week 1 design):
 *   1. pay recurring effects from earlier cards
 *   2. apply the new card's effect
 *   3. record the result in the event log
 */
export class Round {
  readonly roundNumber: RoundNumber;
  readonly totalTurns: number;
  readonly startingWealth: number;
  readonly initialFlags: FlagMap;
  readonly log = new EventLog();

  private readonly deck: Deck;
  private readonly rng: SeededRandom;
  private readonly redrawPolicy: RedrawPolicy;
  private readonly performedActions: RoundAction[] = [];
  private redrawCount = 0;

  private state: PlayerState;
  /** Snapshot taken at the start of the turn. Discarding a card restores it. */
  private turnStartState: PlayerState;
  private turn = 1;
  private currentPhase: RoundPhase = 'awaitingDraw';
  private readonly drawnCardIds = new Set<string>();
  private readonly discardedThisTurn = new Set<string>();

  constructor(config: RoundConfig) {
    this.roundNumber = config.roundNumber;
    this.totalTurns = config.totalTurns;
    this.startingWealth = config.startingWealth;
    this.initialFlags = config.initialFlags ?? {};
    this.deck = config.deck;
    this.rng = config.rng;
    this.redrawPolicy = config.redrawPolicy ?? new NoRedrawPolicy();
    this.state = PlayerState.create(config.startingWealth, config.initialFlags);
    this.turnStartState = this.state;
  }

  // ----- Read-only view used by the UI -----

  get phase(): RoundPhase {
    return this.currentPhase;
  }

  get currentTurn(): number {
    return this.turn;
  }

  get isComplete(): boolean {
    return this.currentPhase === 'complete';
  }

  get isLastTurn(): boolean {
    return this.turn === this.totalTurns;
  }

  get wealth(): number {
    return this.state.wealth;
  }

  /** Redraws already spent in this round. */
  get redrawsUsed(): number {
    return this.redrawCount;
  }

  /** May the player redraw the card on screen? (Instructor approval, if needed, is handled by Game.) */
  get redrawDecision(): RedrawDecision {
    return this.redrawPolicy.check(this.redrawCount);
  }

  /** Everything the player did so far, in order. */
  get actions(): readonly RoundAction[] {
    return this.performedActions;
  }

  /** The card entry shown for the current turn (only when a card has been drawn). */
  get currentEntry(): LogEntry | null {
    return this.currentPhase === 'cardDrawn' ? this.log.entryForTurn(this.turn) : null;
  }

  /** Wealth at each step: [start, after T1, after T2, ...]. */
  trajectory(): number[] {
    return this.log.trajectory(this.startingWealth);
  }

  // ----- Actions -----

  /** Draws and applies one card for the current turn. */
  drawCard(): LogEntry {
    if (this.currentPhase !== 'awaitingDraw') {
      throw new Error(`Cannot draw a card while the round is "${this.currentPhase}".`);
    }
    this.performedActions.push('draw');
    return this.drawAndApply();
  }

  /**
   * "This card doesn't fit my situation": undo the drawn card and draw a different one.
   * The discarded card stays in the log (marked discarded) but does not count toward wealth.
   * The redraw policy limits how often this can happen.
   */
  discardAndRedraw(): LogEntry {
    if (this.currentPhase !== 'cardDrawn') {
      throw new Error('There is no drawn card to discard.');
    }
    const decision = this.redrawDecision;
    if (!decision.allowed) throw new Error(decision.message);
    this.redrawCount += 1;
    this.performedActions.push('redraw');
    const discarded = this.log.markLastDiscarded();
    this.drawnCardIds.delete(discarded.cardId);
    this.discardedThisTurn.add(discarded.cardId);
    return this.drawAndApply();
  }

  /** Moves on after a card was drawn: next turn, or the end of the round. */
  advance(): void {
    if (this.currentPhase !== 'cardDrawn') {
      throw new Error('Draw a card before moving on.');
    }
    this.performedActions.push('next');
    this.turnStartState = this.state;
    this.discardedThisTurn.clear();
    if (this.turn >= this.totalTurns) {
      this.currentPhase = 'complete';
    } else {
      this.turn += 1;
      this.currentPhase = 'awaitingDraw';
    }
  }

  /** Re-applies a saved list of actions (used to restore a round after a page reload). */
  replay(actions: readonly RoundAction[]): void {
    for (const action of actions) {
      if (action === 'draw') this.drawCard();
      else if (action === 'redraw') this.discardAndRedraw();
      else this.advance();
    }
  }

  /** Plays the whole round automatically (used in tests and simulations). */
  autoPlay(): void {
    while (!this.isComplete) {
      if (this.currentPhase === 'awaitingDraw') this.drawCard();
      this.advance();
    }
  }

  // ----- Internals -----

  private drawAndApply(): LogEntry {
    // Step 1: recurring payments from earlier cards.
    const payments = this.turnStartState.ongoingEffects.map((effect) => ({
      cardId: effect.cardId,
      cardText: this.deck.cardById(effect.cardId)?.text ?? '',
      amount: effect.amountPerTurn,
    }));
    const { state: afterOngoing, change: ongoingChange } = this.turnStartState.applyOngoingEffects();

    // Step 2: draw a card and apply its effect.
    const card = this.deck.draw(afterOngoing, this.drawnCardIds, this.discardedThisTurn, this.rng);
    const next = card.applyTo(afterOngoing, this.turn, this.totalTurns);

    const started = next.ongoingEffects.length > afterOngoing.ongoingEffects.length ? next.ongoingEffects[next.ongoingEffects.length - 1] : null;

    // Step 3: record and commit.
    const entry: LogEntry = {
      round: this.roundNumber,
      turn: this.turn,
      cardId: card.id,
      cardText: card.text,
      category: card.category,
      lens: card.lens,
      effectLabel: card.effect.describe(),
      isSimpleEffect: !card.hasComplexEffect,
      ongoingChange,
      ongoing: payments,
      startsOngoing: started ? { amountPerTurn: started.amountPerTurn, remainingTurns: started.remainingTurns } : null,
      cardChange: next.wealth - afterOngoing.wealth,
      wealthBefore: this.turnStartState.wealth,
      wealthAfter: next.wealth,
      discarded: false,
    };
    this.log.append(entry);
    this.drawnCardIds.add(card.id);
    this.state = next;
    this.currentPhase = 'cardDrawn';
    return entry;
  }
}
