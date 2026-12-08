import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import cardsJson from '../src/data/cards.json';
import { CardPool } from '../src/engine/CardPool';
import { Game } from '../src/engine/Game';
import { PERSONA_TEMPLATES } from '../src/engine/Persona';
import type { CardData } from '../src/engine/types';
import { App } from '../src/App';
import { SessionStore } from './sessions';
import { localApi } from './testApi';

/**
 * Renders the real screens (server-side, no browser) for a two-person group that plays all three
 * rounds. It catches a screen that throws while rendering, and a group that gets stuck waiting.
 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const newGame = (store: SessionStore) =>
  new Game(CardPool.fromData(cardsJson as unknown as CardData[]), { pollIntervalMs: 1000 }, localApi(store), null);
const html = (game: Game) => renderToString(<App game={game} />);

async function playTurn(players: Game[]): Promise<void> {
  for (const game of players) {
    await game.poll();
    game.drawCard();
    html(game);
    game.nextTurn();
    html(game);
    await settle();
  }
}

describe('screens render and the group keeps moving (three rounds, two players)', () => {
  it('plays Round 1, 2 and 3 in step', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 4, redrawMode: 'approval', groupSize: 2, syncTurns: true });
    const code = teacher.teacherSession!.code;
    const ana = newGame(store);
    const ben = newGame(store);
    await ana.joinSession(code, 'Ana');
    await ben.joinSession(code, 'Ben');
    expect(html(ana)).toContain('Waiting');

    await teacher.startRound(1);
    for (const game of [ana, ben]) await game.poll();
    expect(html(teacher)).toContain('Instructor dashboard');
    for (let turn = 0; turn < 4; turn += 1) await playTurn([ana, ben]);
    for (const game of [ana, ben]) await game.poll();
    expect(html(ana)).toContain('Round 1 results');

    await teacher.startRound(2);
    for (const game of [ana, ben]) await game.poll();
    ana.continueToRoundTwo();
    ben.continueToRoundTwo();
    expect(html(ana)).toContain('Draw starting money');
    await ana.revealStart(2);
    await ben.revealStart(2);
    await ana.poll();
    expect(html(ana)).toContain('Group');
    ana.beginRoundTwo();
    ben.beginRoundTwo();
    for (let turn = 0; turn < 4; turn += 1) await playTurn([ana, ben]);
    for (const game of [ana, ben]) await game.poll();
    expect(html(ana)).toContain('Round 1 vs. Round 2');

    await teacher.startRound(3);
    for (const game of [ana, ben]) await game.poll();
    expect(ana.canStartRoundThree).toBe(true);
    ana.continueToRoundThree();
    ben.continueToRoundThree();
    expect(html(ana)).toContain('Round 3');
    await ana.chooseRoundThree({ ...PERSONA_TEMPLATES[0].profile }, ['skip-college']);
    await ben.chooseRoundThree({ ...PERSONA_TEMPLATES[3].profile }, []);
    ana.beginRoundThree();
    ben.beginRoundThree();

    // Turn 1, then Ana is ahead and has to wait for Ben on turn 2.
    await ana.poll();
    ana.drawCard();
    ana.nextTurn();
    await settle();
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual(['Ben']);
    expect(html(ana)).toContain('Waiting for Ben');
    await ben.poll();
    ben.drawCard();
    ben.nextTurn();
    await settle();
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual([]);
    ana.drawCard();
    expect(html(ana)).toContain('Next turn');
    ana.nextTurn();
    for (let turn = 2; turn < 4; turn += 1) await playTurn([ben, ana]);
    for (const game of [ana, ben]) await game.poll();
    expect(ana.phase).toBe('round3Results');
    expect(html(ana)).toContain('Round 3 results');
    ana.openAssignment();
    expect(html(ana)).toContain('Discussion');
  });
});
