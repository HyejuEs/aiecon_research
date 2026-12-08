import { describe, expect, it } from 'vitest';
import cardsJson from '../data/cards.json';
import { CardPool } from './CardPool';
import { replayWithout } from './Counterfactual';
import { Deck } from './Deck';
import { Round } from './Round';
import { SeededRandom } from './SeededRandom';
import type { CardData } from './types';

const cards = CardPool.fromData(cardsJson as unknown as CardData[]).approvedCards();
const deck = new Deck(cards);

const playRound = (seed: number, startingWealth = 10_000, totalTurns = 4): Round => {
  const round = new Round({ roundNumber: 1, startingWealth, totalTurns, deck, rng: new SeededRandom(seed) });
  round.autoPlay();
  return round;
};

describe('replayWithout', () => {
  it('replaying with nothing removed reproduces the real trajectory exactly', () => {
    for (let seed = 0; seed < 300; seed += 1) {
      const round = playRound(seed, seed % 2 === 0 ? 10_000 : 2_000);
      expect(replayWithout(round, deck, 0).trajectory).toEqual(round.trajectory());
    }
  });

  it('removing a card leaves its turn empty and keeps the path the same length', () => {
    const round = playRound(7);
    const result = replayWithout(round, deck, 2);
    expect(result.trajectory).toHaveLength(round.trajectory().length);
    // Turn 1 is untouched.
    expect(result.trajectory[1]).toBe(round.trajectory()[1]);
  });

  it('removing a fixed-amount card changes the final wealth by that amount (no recurring or percent cards)', () => {
    // Find a seed where every card is a plain fixed amount.
    for (let seed = 0; seed < 500; seed += 1) {
      const round = playRound(seed);
      const entries = round.log.activeEntries();
      const allFixed = entries.every((entry) => entry.isSimpleEffect);
      if (!allFixed) continue;
      const target = entries[1];
      const result = replayWithout(round, deck, target.turn);
      const finalReal = round.trajectory()[round.totalTurns];
      expect(result.droppedTurns.length === 0 ? result.trajectory[round.totalTurns] : NaN).toBe(
        finalReal - (target.wealthAfter - target.wealthBefore),
      );
      return;
    }
    throw new Error('no all-fixed round found to test');
  });

  it('removing the student-loan card also removes cards that needed the loan', () => {
    for (let seed = 0; seed < 5000; seed += 1) {
      const round = playRound(seed);
      const entries = round.log.activeEntries();
      const loan = entries.find((entry) => entry.cardId === 'edu_loans_25k');
      const needsLoan = entries.find(
        (entry) => entry.turn > (loan?.turn ?? 99) && (entry.cardId === 'wealth_loan_forgiveness' || entry.cardId === 'family_cover_loans'),
      );
      if (!loan || !needsLoan) continue;
      const result = replayWithout(round, deck, loan.turn);
      expect(result.droppedTurns).toContain(needsLoan.turn);
      return;
    }
    throw new Error('no round with loan followed by a loan-dependent card found');
  });
});
