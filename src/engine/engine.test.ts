import { describe, expect, it } from 'vitest';
import cardsJson from '../data/cards.json';
import { Card } from './Card';
import { CardPool } from './CardPool';
import { ClassStatistics } from './ClassStatistics';
import { Deck } from './Deck';
import { EffectFactory } from './effects/EffectFactory';
import { PlayerState } from './PlayerState';
import { Round } from './Round';
import { SeededRandom } from './SeededRandom';
import { createRedrawPolicy } from './RedrawPolicy';
import type { CardData, FlagName } from './types';

const allCardData = cardsJson as unknown as CardData[];

/** Helper: builds a tiny card for focused tests. */
function makeCard(overrides: Partial<CardData> & Pick<CardData, 'id'>): Card {
  return Card.fromData({
    category: 'career',
    lens: 'opportunity',
    text: overrides.id,
    effect: { type: 'fixed', amount: 0 },
    status: 'approved',
    ...overrides,
  });
}

describe('SeededRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const a = new SeededRandom(7);
    const b = new SeededRandom(7);
    expect([a.nextFloat(), a.nextFloat(), a.nextFloat()]).toEqual([
      b.nextFloat(),
      b.nextFloat(),
      b.nextFloat(),
    ]);
  });

  it('produces different sequences for different seeds', () => {
    expect(new SeededRandom(1).nextFloat()).not.toBe(new SeededRandom(2).nextFloat());
  });
});

describe('card effects', () => {
  const context = { wealth: 20_000, turn: 1, totalTurns: 4 };

  it('fixed adds a constant', () => {
    expect(EffectFactory.create({ type: 'fixed', amount: -5000 }).resolve(context).immediateChange).toBe(-5000);
  });

  it('multiplier only applies to positive wealth', () => {
    const effect = EffectFactory.create({ type: 'multiplier', factor: 1.2 });
    expect(effect.resolve(context).immediateChange).toBe(4000);
    expect(effect.resolve({ ...context, wealth: -3000 }).immediateChange).toBe(0);
  });

  it('halve removes half of positive wealth', () => {
    const effect = EffectFactory.create({ type: 'halve' });
    expect(effect.resolve(context).immediateChange).toBe(-10_000);
    expect(effect.resolve({ ...context, wealth: -3000 }).immediateChange).toBe(0);
  });

  it('recurring pays now and on every remaining turn', () => {
    const result = EffectFactory.create({ type: 'recurring', amount: 10_000 }).resolve(context);
    expect(result.immediateChange).toBe(10_000);
    expect(result.ongoing).toEqual({ amountPerTurn: 10_000, remainingTurns: 3 });
  });

  it('recurring has no ongoing part on the last turn', () => {
    const result = EffectFactory.create({ type: 'recurring', amount: 10_000 }).resolve({ ...context, turn: 4 });
    expect(result.ongoing).toBeNull();
  });

  it('multi-stage uses different first and later amounts', () => {
    const result = EffectFactory.create({ type: 'multiStage', initialAmount: -30_000, followUpAmount: -10_000 }).resolve(context);
    expect(result.immediateChange).toBe(-30_000);
    expect(result.ongoing?.amountPerTurn).toBe(-10_000);
  });
});

describe('PlayerState', () => {
  it('is immutable and counts recurring effects down', () => {
    const start = PlayerState.create(1000).withOngoingEffect({ cardId: 'x', amountPerTurn: 500, remainingTurns: 2 });
    const first = start.applyOngoingEffects();
    expect(first.change).toBe(500);
    expect(first.state.wealth).toBe(1500);
    expect(start.wealth).toBe(1000);
    const second = first.state.applyOngoingEffects();
    expect(second.state.ongoingEffects).toHaveLength(0);
  });
});

describe('Card eligibility', () => {
  it('divorce requires marriage and stable job is blocked while employed', () => {
    const pool = CardPool.fromData(allCardData);
    const cards = pool.approvedCards();
    const divorce = cards.find((c) => c.id === 'wealth_divorce')!;
    const stableJob = cards.find((c) => c.id === 'career_stable_job')!;
    const none = new Set<string>();

    const single = PlayerState.create(0);
    expect(divorce.isEligible(single, none)).toBe(false);
    expect(divorce.isEligible(single.withFlags({ married: true }), none)).toBe(true);

    expect(stableJob.isEligible(single, none)).toBe(true);
    expect(stableJob.isEligible(single.withFlags({ employed: true }), none)).toBe(false);
  });

  it('draft cards are never eligible', () => {
    const draft = makeCard({ id: 'draft', status: 'draft' });
    expect(draft.isEligible(PlayerState.create(0), new Set())).toBe(false);
  });
});

describe('Round', () => {
  const buildRound = (cards: Card[], seed = 1) =>
    new Round({ roundNumber: 1, startingWealth: 10_000, totalTurns: 4, deck: new Deck(cards), rng: new SeededRandom(seed), redrawPolicy: createRedrawPolicy('oneFree', 1) });

  it('plays four turns and records a five-point trajectory', () => {
    const round = buildRound(CardPool.fromData(allCardData).approvedCards());
    round.autoPlay();
    expect(round.isComplete).toBe(true);
    expect(round.trajectory()).toHaveLength(5);
    expect(round.log.activeEntries()).toHaveLength(4);
  });

  it('is reproducible for the same seed', () => {
    const cards = CardPool.fromData(allCardData).approvedCards();
    const a = buildRound(cards, 42);
    const b = buildRound(cards, 42);
    a.autoPlay();
    b.autoPlay();
    expect(a.trajectory()).toEqual(b.trajectory());
  });

  it('discard restores wealth and never redraws the same card this turn', () => {
    const cards = [
      makeCard({ id: 'a', effect: { type: 'fixed', amount: 1000 } }),
      makeCard({ id: 'b', effect: { type: 'fixed', amount: 2000 } }),
    ];
    const round = buildRound(cards);
    const first = round.drawCard();
    const second = round.discardAndRedraw();
    expect(second.cardId).not.toBe(first.cardId);
    expect(round.wealth).toBe(10_000 + second.cardChange);
    expect(round.log.activeEntries()).toHaveLength(1);
    expect(round.log.allEntries()).toHaveLength(2);
  });

  it('pays recurring effects on later turns, before the new card', () => {
    const recurring = makeCard({ id: 'r', effect: { type: 'recurring', amount: 1000 } });
    const filler = makeCard({ id: 'f', repeatable: true, effect: { type: 'fixed', amount: 0 } });
    const round = buildRound([recurring, filler]);
    // Turn 1: force the recurring card by drawing until it appears with a fixed seed search.
    let seed = 0;
    let probe = buildRound([recurring, filler], seed);
    while (probe.drawCard().cardId !== 'r') {
      seed += 1;
      probe = buildRound([recurring, filler], seed);
    }
    const turn1 = probe.log.entryForTurn(1);
    expect(turn1?.startsOngoing).toEqual({ amountPerTurn: 1000, remainingTurns: 3 });
    expect(turn1?.ongoing).toEqual([]);
    probe.advance();
    const turn2 = probe.drawCard();
    expect(turn2.ongoingChange).toBe(1000);
    expect(turn2.ongoing).toEqual([expect.objectContaining({ cardId: 'r', amount: 1000 })]);
    expect(round.trajectory()).toEqual([10_000]);
  });

  it('refuses invalid action order', () => {
    const round = buildRound([makeCard({ id: 'a' })]);
    expect(() => round.advance()).toThrow();
    round.drawCard();
    expect(() => round.drawCard()).toThrow();
  });
});

describe('ClassStatistics', () => {
  const stats = new ClassStatistics([
    [10, 20, 30],
    [10, 10, 10],
    [10, 0, -10],
    [10, 40, 50],
  ]);

  it('computes per-turn mean, median, min and max', () => {
    expect(stats.meanByTurn()).toEqual([10, 17.5, 20]);
    expect(stats.medianByTurn()).toEqual([10, 15, 20]);
    expect(stats.minByTurn()).toEqual([10, 0, -10]);
    expect(stats.maxByTurn()).toEqual([10, 40, 50]);
  });

  it('computes the top-quarter minus bottom-quarter gap', () => {
    expect(stats.gap()).toBe(60);
  });
});

describe('card data', () => {
  it('has 40 approved cards with unique ids', () => {
    const ids = allCardData.map((c) => c.id);
    expect(allCardData).toHaveLength(40);
    expect(new Set(ids).size).toBe(40);
    expect(allCardData.every((c) => c.status === 'approved')).toBe(true);
  });
});

describe('chain rules (card eligibility by life status)', () => {
  const cards = CardPool.fromData(allCardData).approvedCards();
  const byId = (id: string) => cards.find((c) => c.id === id)!;
  const none = new Set<string>();
  const start = PlayerState.create(10_000);

  it('layoff and unemployment cards need a job', () => {
    expect(byId('career_downsizing').isEligible(start, none)).toBe(false);
    expect(byId('career_unemployment').isEligible(start, none)).toBe(false);
    const employed = start.withFlags({ employed: true });
    expect(byId('career_downsizing').isEligible(employed, none)).toBe(true);
    expect(byId('career_unemployment').isEligible(employed, none)).toBe(true);
  });

  it('graduate school needs a degree; drop-out is impossible after graduating', () => {
    expect(byId('edu_grad_school').isEligible(start, none)).toBe(false);
    const graduate = start.withFlags({ hasDegree: true });
    expect(byId('edu_grad_school').isEligible(graduate, none)).toBe(true);
    expect(byId('edu_drop_out').isEligible(graduate, none)).toBe(false);
  });

  it('loan help and forgiveness need student loans', () => {
    expect(byId('wealth_loan_forgiveness').isEligible(start, none)).toBe(false);
    expect(byId('family_cover_loans').isEligible(start, none)).toBe(false);
    expect(byId('wealth_loan_forgiveness').isEligible(start.withFlags({ hasLoans: true }), none)).toBe(true);
  });

  it('a second business cannot start while one is running; disability benefits need an accident', () => {
    expect(byId('career_business_fail').isEligible(start, none)).toBe(true); // starting a business is a first step
    expect(byId('career_business_success').isEligible(start.withFlags({ ownsBusiness: true }), none)).toBe(false);
    expect(byId('health_disability_benefits').isEligible(start, none)).toBe(false);
    expect(byId('health_disability_benefits').isEligible(start.withFlags({ hadAccident: true }), none)).toBe(true);
  });

  it('always leaves at least one drawable card, whatever the life status', () => {
    const flags: FlagName[] = ['employed', 'married', 'ownsHome', 'hasDegree', 'hasLoans', 'ownsBusiness', 'hasChild', 'hadAccident'];
    const deck = new Deck(cards);
    for (let mask = 0; mask < 1 << flags.length; mask += 1) {
      const state = PlayerState.create(0, Object.fromEntries(flags.map((f, i) => [f, Boolean(mask & (1 << i))])));
      expect(deck.eligibleCards(state, new Set(cards.map((c) => c.id).filter((id) => !byId(id).repeatable))).length).toBeGreaterThan(0);
    }
  });

  it('never draws a layoff for someone who never had a job, over many seeds', () => {
    const deck = new Deck(cards);
    for (let seed = 0; seed < 300; seed += 1) {
      const round = new Round({ roundNumber: 1, startingWealth: 10_000, totalTurns: 4, deck, rng: new SeededRandom(seed) });
      let employed = false;
      while (!round.isComplete) {
        const entry = round.drawCard();
        if (entry.cardId === 'career_downsizing' || entry.cardId === 'career_unemployment') expect(employed).toBe(true);
        const card = cards.find((c) => c.id === entry.cardId)!;
        if (card.setsFlags.employed !== undefined) employed = card.setsFlags.employed;
        round.advance();
      }
    }
  });
});

describe('redraw policies', () => {
  const twoCards = () => [
    makeCard({ id: 'a', effect: { type: 'fixed', amount: 1000 }, repeatable: true }),
    makeCard({ id: 'b', effect: { type: 'fixed', amount: 2000 }, repeatable: true }),
    makeCard({ id: 'c', effect: { type: 'fixed', amount: 3000 }, repeatable: true }),
  ];
  const roundWith = (mode: 'off' | 'approval' | 'oneFree') =>
    new Round({
      roundNumber: 1,
      startingWealth: 0,
      totalTurns: 4,
      deck: new Deck(twoCards()),
      rng: new SeededRandom(3),
      redrawPolicy: createRedrawPolicy(mode, 1),
    });

  it('off: redraw is refused', () => {
    const round = roundWith('off');
    round.drawCard();
    expect(round.redrawDecision.allowed).toBe(false);
    expect(() => round.discardAndRedraw()).toThrow();
  });

  it('oneFree: a single redraw per round, then refused', () => {
    const round = roundWith('oneFree');
    round.drawCard();
    expect(round.redrawDecision).toMatchObject({ allowed: true, requiresApproval: false });
    round.discardAndRedraw();
    expect(round.redrawsUsed).toBe(1);
    expect(round.redrawDecision.allowed).toBe(false);
    expect(() => round.discardAndRedraw()).toThrow();
    round.advance();
    round.drawCard();
    expect(() => round.discardAndRedraw()).toThrow(); // budget is per round, not per turn
  });

  it('approval: always allowed by the engine but flagged as needing the instructor, however often it is used', () => {
    const round = roundWith('approval');
    round.drawCard();
    for (let i = 0; i < 5; i += 1) {
      expect(round.redrawDecision).toMatchObject({ allowed: true, requiresApproval: true });
      round.discardAndRedraw();
    }
    expect(round.redrawsUsed).toBe(5);
  });
});

describe('Round replay', () => {
  it('rebuilds the exact same round from the saved actions', () => {
    const cards = CardPool.fromData(allCardData).approvedCards();
    const make = () =>
      new Round({
        roundNumber: 1,
        startingWealth: 10_000,
        totalTurns: 4,
        deck: new Deck(cards),
        rng: new SeededRandom(99),
        redrawPolicy: createRedrawPolicy('oneFree', 1),
      });
    const original = make();
    original.drawCard();
    original.discardAndRedraw();
    original.advance();
    original.drawCard();
    original.advance();

    const restored = make();
    restored.replay(original.actions);
    expect(restored.trajectory()).toEqual(original.trajectory());
    expect(restored.currentTurn).toBe(original.currentTurn);
    expect(restored.redrawsUsed).toBe(1);
  });
});

describe('ClassStatistics with students at different points', () => {
  it('uses only finished students for final numbers and everyone for early turns', () => {
    const stats = new ClassStatistics([[10, 20, 30], [10, 0, -10], [10, 40]], 3);
    expect(stats.studentCount).toBe(3);
    expect(stats.finishedCount).toBe(2);
    expect(stats.finalValues()).toEqual([30, -10]);
    expect(stats.meanByTurn()).toEqual([10, 20, 10]);
    expect(stats.percentileOf(30)).toBe(50);
  });
});

describe('card data', () => {
  it('every chain rule refers to a flag some card can set', () => {
    const settable = new Set<string>();
    allCardData.forEach((card) => Object.keys(card.setsFlags ?? {}).forEach((flag) => settable.add(flag)));
    allCardData.forEach((card) => {
      Object.keys({ ...card.requires, ...card.blocksIf }).forEach((flag) => {
        expect(settable.has(flag), `${card.id} uses ${flag}`).toBe(true);
      });
    });
  });
});
