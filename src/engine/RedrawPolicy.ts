import type { RedrawMode } from './types';

/** Answer to "may this player redraw right now?". */
export interface RedrawDecision {
  allowed: boolean;
  /** True when the instructor has to approve each redraw (the UI then sends a request instead). */
  requiresApproval: boolean;
  /** Short explanation shown to the player. */
  message: string;
}

/**
 * Strategy: the rule for "Discard & redraw".
 *
 * Why not free redraws? A player could keep redrawing until a card suits them, which erases the
 * luck and structure the simulation is meant to show. Hard conflicts are already prevented when
 * the deck is built (chain rules in cards.json), so redraw is only a safety valve.
 */
export interface RedrawPolicy {
  readonly mode: RedrawMode;
  /** `redrawsUsed` is the number of redraws already spent in this round. */
  check(redrawsUsed: number): RedrawDecision;
}

/** No redraws at all. The card you draw is the card you play. */
export class NoRedrawPolicy implements RedrawPolicy {
  readonly mode = 'off' as const;

  check(): RedrawDecision {
    return { allowed: false, requiresApproval: false, message: 'Redraw is turned off for this session.' };
  }
}

/**
 * The instructor approves every single redraw, so there is no count limit: a student can report a card as
 * often as needed (also the card that replaced it), and each report is a separate decision. The dashboard
 * shows how many each student has used.
 */
export class ApprovalRedrawPolicy implements RedrawPolicy {
  readonly mode = 'approval' as const;

  check(): RedrawDecision {
    return {
      allowed: true,
      requiresApproval: true,
      message: 'Tell your instructor why the card does not fit. They approve or deny the redraw.',
    };
  }
}

/** A limited number of redraws per round with no approval (the redrawn card is final). */
export class OneFreeRedrawPolicy implements RedrawPolicy {
  readonly mode = 'oneFree' as const;

  constructor(private readonly budgetPerRound: number) {}

  check(redrawsUsed: number): RedrawDecision {
    if (redrawsUsed >= this.budgetPerRound) {
      return { allowed: false, requiresApproval: false, message: 'You have used your redraw for this round.' };
    }
    return {
      allowed: true,
      requiresApproval: false,
      message: 'You can redraw once this round. The new card is final.',
    };
  }
}

export function createRedrawPolicy(mode: RedrawMode, budgetPerRound = 1): RedrawPolicy {
  switch (mode) {
    case 'off':
      return new NoRedrawPolicy();
    case 'approval':
      return new ApprovalRedrawPolicy();
    case 'oneFree':
      return new OneFreeRedrawPolicy(budgetPerRound);
  }
}
