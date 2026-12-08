import type { Game } from '../../engine/Game';
import type { Lens, RoundNumber } from '../../engine/types';
import type {
  CardSummary,
  ReflectionFacts,
  ReflectionLanguage,
  ReflectionRoundFacts,
  RedrawRecord,
} from '../../shared/api';

/**
 * View model: collects the numbers the AI is allowed to talk about.
 * Everything is computed here from the game data; the model only phrases it.
 */
export function buildStudentFacts(game: Game, language: ReflectionLanguage): ReflectionFacts | null {
  const rounds: ReflectionRoundFacts[] = [];
  for (const roundNumber of [1, 2, 3] as RoundNumber[]) {
    const round = game.getRound(roundNumber);
    const statistics = game.classStatistics(roundNumber);
    if (!round || !round.isComplete || !statistics) continue;

    const trajectory = round.trajectory();
    const finalWealth = trajectory[trajectory.length - 1];
    const cards: CardSummary[] = round.log.activeEntries().map((entry) => ({
      turn: entry.turn,
      cardText: entry.cardText,
      category: entry.category,
      lens: entry.lens,
      change: entry.wealthAfter - entry.wealthBefore,
    }));
    const redraws: RedrawRecord[] = round.log
      .allEntries()
      .filter((entry) => entry.discarded)
      .map((entry) => ({ turn: entry.turn, cardText: entry.cardText, category: entry.category, lens: entry.lens }));

    rounds.push({
      round: roundNumber,
      startingWealth: round.startingWealth,
      finalWealth,
      classMedianFinal: statistics.finalMedian(),
      classGap: statistics.gap(),
      finishedCount: statistics.finishedCount,
      percentile: statistics.percentileOf(finalWealth),
      cards,
      redraws,
      persona: roundNumber === 3 ? game.roundThreeChoice?.persona.name : undefined,
      gaveUp: roundNumber === 3 ? game.pathTitles(game.roundThreeChoice?.paths ?? []) : undefined,
      lensTotals: null,
    });
  }
  return rounds.length === 0 ? null : { kind: 'student', language, totalTurns: game.totalTurns, rounds };
}

/** Class-level facts for the instructor's discussion questions. */
export function buildClassFacts(game: Game, language: ReflectionLanguage): ReflectionFacts | null {
  const view = game.instructorView;
  if (!view) return null;
  const rounds: ReflectionRoundFacts[] = [];
  for (const roundNumber of [1, 2, 3] as RoundNumber[]) {
    const statistics = game.teacherStatistics(roundNumber);
    if (!statistics || statistics.finishedCount === 0) continue;

    const lensTotals: Record<Lens, number> = { opportunity: 0, disruption: 0, support: 0 };
    view.players.forEach((player) => {
      player.rounds[roundNumber]?.progress?.cards.forEach((card) => {
        lensTotals[card.lens] += 1;
      });
    });
    rounds.push({
      round: roundNumber,
      startingWealth: null,
      finalWealth: null,
      classMedianFinal: statistics.finalMedian(),
      classGap: statistics.gap(),
      finishedCount: statistics.finishedCount,
      percentile: null,
      cards: [],
      redraws: [],
      lensTotals,
    });
  }
  return rounds.length === 0 ? null : { kind: 'class', language, totalTurns: game.totalTurns, rounds };
}
