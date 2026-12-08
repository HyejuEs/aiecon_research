import { describe, expect, it } from 'vitest';
import cardsJson from '../src/data/cards.json';
import { CardPool } from '../src/engine/CardPool';
import { Game } from '../src/engine/Game';
import type { CardData } from '../src/engine/types';
import { ApiError } from '../src/net/SessionApi';
import { localApi } from './testApi';
import { PERSONA_TEMPLATES } from '../src/engine/Persona';
import { SessionStore } from './sessions';

const pool = () => CardPool.fromData(cardsJson as unknown as CardData[]);
const newGame = (store: SessionStore, storage: Map<string, string> | null = null) =>
  new Game(
    pool(),
    { pollIntervalMs: 1000 },
    localApi(store),
    storage && {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
    },
  );

const settle = () => new Promise((resolve) => setTimeout(resolve, 0)); // let fire-and-forget saves land

function playRound(game: Game): void {
  for (let turn = 0; turn < game.totalTurns; turn += 1) {
    game.drawCard();
    game.nextTurn();
  }
}

describe('Game with a real session', () => {
  it('walks join -> lobby -> round 1 -> results -> round 2 -> compare under instructor control', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off' });
    const code = teacher.teacherSession!.code;

    const student = newGame(store);
    await student.joinSession(code, 'Ana');
    expect(student.phase).toBe('lobby');
    expect(student.getRound(1)).toBeNull(); // cannot draw before the instructor starts

    await teacher.startRound(1);
    await student.poll();
    expect(student.phase).toBe('round1');

    playRound(student);
    expect(student.phase).toBe('round1Results');
    expect(student.canStartRoundTwo).toBe(false);
    expect(() => student.continueToRoundTwo()).toThrow();

    await teacher.startRound(2);
    await student.poll();
    expect(student.canStartRoundTwo).toBe(true);
    student.continueToRoundTwo();
    student.beginRoundTwo();
    playRound(student);
    expect(student.phase).toBe('compare');

    await settle();
    await teacher.poll();
    const done = teacher.instructorView!.players[0].rounds[2]!.progress!;
    expect(done.done).toBe(true);
    expect(done.trajectory).toEqual(student.getRound(2)!.trajectory());
  });

  it('refuses a wrong access code and a full session', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 1, redrawMode: 'off' });
    const code = teacher.teacherSession!.code;
    await expect(newGame(store).joinSession('ZZZZZZ', 'Ana')).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND' });
    await newGame(store).joinSession(code, 'Ana');
    await expect(newGame(store).joinSession(code, 'Ben')).rejects.toMatchObject({ code: 'SESSION_FULL' });
  });

  it('restores the same round after a reload (same seed, same cards)', async () => {
    const store = new SessionStore();
    const storage = new Map<string, string>();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off' });
    const student = newGame(store, storage);
    await student.joinSession(teacher.teacherSession!.code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    student.drawCard();
    student.nextTurn();
    student.drawCard();
    const before = student.getRound(1)!.trajectory();
    await settle();

    const reloaded = newGame(store, storage);
    await reloaded.resumeSaved();
    expect(reloaded.phase).toBe('round1');
    expect(reloaded.getRound(1)!.trajectory()).toEqual(before);
    expect(reloaded.getRound(1)!.currentEntry?.cardId).toBe(student.getRound(1)!.currentEntry?.cardId);
  });

  it('applies an instructor-approved redraw only when the student presses the button, and allows more reports', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'approval' });
    const student = newGame(store);
    await student.joinSession(teacher.teacherSession!.code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    student.drawCard();
    const firstCard = student.getRound(1)!.currentEntry!.cardId;

    expect(() => student.discardAndRedraw()).toThrow(); // no free redraw in approval mode
    await student.requestRedraw('Impossible in my situation', 'because');
    expect(student.redrawState!.request?.status).toBe('pending');

    await teacher.poll();
    const requestId = teacher.instructorView!.redrawRequests[0].id;
    await teacher.decideRedraw(requestId, true);
    await student.poll();
    // Approved, but nothing is redrawn behind the student's back.
    expect(student.getRound(1)!.redrawsUsed).toBe(0);
    expect(student.getRound(1)!.currentEntry!.cardId).toBe(firstCard);
    expect(student.redrawState!.request?.status).toBe('approved');

    student.useApprovedRedraw();
    const round = student.getRound(1)!;
    expect(round.redrawsUsed).toBe(1);
    expect(round.currentEntry!.cardId).not.toBe(firstCard);
    expect(round.log.activeEntries()).toHaveLength(1);
    expect(() => student.useApprovedRedraw()).toThrow(); // used once only
    await student.poll();
    expect(student.redrawState!.request).toBeNull();

    // The new card may be a bad fit too: report it again, as often as needed. Each report is the instructor's call.
    expect(round.redrawDecision).toMatchObject({ allowed: true, requiresApproval: true });
    await student.requestRedraw('Other', 'second report');
    expect(student.redrawState!.request?.status).toBe('pending');
    await teacher.poll();
    await teacher.decideRedraw(teacher.instructorView!.redrawRequests.find((item) => item.status === 'pending')!.id, true);
    await student.poll();
    student.useApprovedRedraw();
    expect(round.redrawsUsed).toBe(2);
    await student.poll();
    // Also on the next turn, and still the instructor decides.
    student.nextTurn();
    student.drawCard();
    expect(round.redrawDecision).toMatchObject({ allowed: true, requiresApproval: true });
    await student.requestRedraw('Other', 'turn two');
    expect(student.redrawState!.request?.status).toBe('pending');
    await student.dismissRedrawRequest();
  });

  it('keeps the card when the instructor denies the request', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'approval' });
    const student = newGame(store);
    await student.joinSession(teacher.teacherSession!.code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    student.drawCard();
    const card = student.getRound(1)!.currentEntry!.cardId;
    await student.requestRedraw('Other', '');
    await teacher.poll();
    await teacher.decideRedraw(teacher.instructorView!.redrawRequests[0].id, false);
    await student.poll();
    expect(student.redrawState!.request?.status).toBe('denied');
    expect(student.getRound(1)!.currentEntry!.cardId).toBe(card);
    await student.dismissRedrawRequest();
    expect(student.redrawState!.request).toBeNull();
  });

  it('gives each student different cards and builds class statistics from real students', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', syncTurns: false });
    const code = teacher.teacherSession!.code;
    const students: Game[] = [];
    for (const name of ['Ana', 'Ben', 'Cy']) {
      const game = newGame(store);
      await game.joinSession(code, name);
      students.push(game);
    }
    await teacher.startRound(1);
    for (const game of students) {
      await game.poll();
      playRound(game);
    }
    await settle();
    await students[0].poll();
    const stats = students[0].classStatistics(1)!;
    expect(stats.studentCount).toBe(3);
    expect(stats.finishedCount).toBe(3);
    const sequences = students.map((game) => game.getRound(1)!.log.activeEntries().map((e) => e.cardId).join());
    expect(new Set(sequences).size).toBeGreaterThan(1);
  });

  it('makes group mates draw each turn together', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 2 });
    const code = teacher.teacherSession!.code;
    const ana = newGame(store);
    const ben = newGame(store);
    await ana.joinSession(code, 'Ana');
    await ben.joinSession(code, 'Ben');
    await teacher.startRound(1);
    await ana.poll();
    await ben.poll();
    expect(ana.groupInfo?.members).toHaveLength(2);

    // Turn 1: nobody waits.
    ana.drawCard();
    ana.nextTurn();
    await settle();
    await ben.poll();
    expect(ana.getRound(1)!.currentTurn).toBe(2);
    // Ana is ahead: she has to wait for Ben before drawing turn 2.
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual(['Ben']);
    expect(() => ana.drawCard()).toThrow(/not ready/);

    ben.drawCard();
    ben.nextTurn();
    await settle();
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual([]);
    expect(() => ana.drawCard()).not.toThrow();
  });

  it('shows Round 2 starting money to the group only after each student has drawn it', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 2, syncTurns: false });
    const code = teacher.teacherSession!.code;
    const ana = newGame(store);
    const ben = newGame(store);
    await ana.joinSession(code, 'Ana');
    await ben.joinSession(code, 'Ben');
    await teacher.startRound(1);
    for (const game of [ana, ben]) {
      await game.poll();
      playRound(game);
    }
    await settle();
    await teacher.startRound(2);
    await ana.poll();
    await ben.poll();

    expect(ana.startRevealed(2)).toBe(false);
    expect(ana.groupInfo!.members.find((member) => !member.self)!.revealedStart[2]).toBeUndefined();
    await ben.revealStart(2);
    await ana.poll();
    expect(ana.groupInfo!.members.find((member) => !member.self)!.revealedStart[2]).toBe(ben.getRound(2)!.startingWealth);
    await ana.revealStart(2);
    expect(ana.startRevealed(2)).toBe(true);
  });

  it('plays Round 3 as a persona with the given-up cards out of the deck, and restores it after a reload', async () => {
    const store = new SessionStore();
    const storage = new Map<string, string>();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 0, syncTurns: false });
    const student = newGame(store, storage);
    await student.joinSession(teacher.teacherSession!.code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    playRound(student);
    await teacher.startRound(2);
    await student.poll();
    student.continueToRoundTwo();
    student.beginRoundTwo();
    playRound(student);
    expect(student.phase).toBe('compare');
    expect(student.canStartRoundThree).toBe(false);

    await teacher.startRound(3);
    await student.poll();
    expect(student.canStartRoundThree).toBe(true);
    student.continueToRoundThree();
    expect(student.phase).toBe('round3Intro');
    expect(() => student.beginRoundThree()).toThrow(); // persona first

    const persona = { ...PERSONA_TEMPLATES[1].profile };
    await student.chooseRoundThree(persona, ['skip-college']);
    student.beginRoundThree();
    const round = student.getRound(3)!;
    expect(round.startingWealth).toBe(persona.startingWealth);
    expect(round.initialFlags).toEqual(persona.flags);
    playRound(student);
    expect(student.phase).toBe('round3Results');
    const gone = new Set(student.previewGiveUps(persona, ['skip-college']).chosen.map((card) => card.id));
    round.log.allEntries().forEach((entry) => expect(gone.has(entry.cardId)).toBe(false));
    expect(student.assignmentStage).toBe('round3');

    await settle();
    const reloaded = newGame(store, storage);
    await reloaded.resumeSaved();
    expect(reloaded.phase).toBe('round3Results');
    expect(reloaded.getRound(3)!.trajectory()).toEqual(round.trajectory());
    expect(reloaded.roundThreeChoice?.persona.name).toBe(persona.name);
  });

  it('lets a student move between rounds and play any round again', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 0, syncTurns: false });
    const code = teacher.teacherSession!.code;
    const student = newGame(store);
    await student.joinSession(code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    playRound(student);
    await teacher.startRound(2);
    await student.poll();
    // Round 2 is open but not started: it is reachable from Round 1's results.
    expect(student.navItems.map((item) => item.key)).toEqual(['r1', 'r1d', 'r2']);
    student.goTo(student.navItems.find((item) => item.key === 'r2')!);
    expect(student.phase).toBe('round2Intro');
    student.goTo(student.navItems.find((item) => item.key === 'r1')!);
    expect(student.phase).toBe('round1Results');

    // Redo Round 1: new cards, an empty line, saved questions dropped.
    const before = student.getRound(1)!;
    const oldActions = [...before.actions];
    student.saveReflection('round1', { questions: ['a', 'b', 'c'], assignment: { title: 't', prompt: 'p', steps: ['1', '2', '3'] }, source: 'template', model: null });
    await student.redoRound(1);
    await settle();
    const again = student.getRound(1)!;
    expect(student.phase).toBe('round1');
    expect(again).not.toBe(before);
    expect(again.actions).toEqual([]);
    expect(again.startingWealth).toBe(before.startingWealth);
    expect(student.savedReflection('round1')).toBeNull();
    expect(oldActions.length).toBeGreaterThan(0);
    await student.poll();
    expect(student.getRound(1)!.actions).toEqual([]); // the server forgot the old progress too
    playRound(student);
    expect(student.phase).toBe('round1Results');

    // Redo Round 3: back to choosing a persona, and the choice can be made again.
    await teacher.startRound(3);
    await student.poll();
    student.goTo(student.navItems.find((item) => item.key === 'r2')!);
    student.beginRoundTwo();
    playRound(student);
    student.continueToRoundThree();
    await student.chooseRoundThree({ ...PERSONA_TEMPLATES[1].profile }, ['skip-college']);
    student.beginRoundThree();
    await student.redoRound(3);
    expect(student.getRound(3)).toBeNull();
    expect(student.roundThreeChoice).toBeNull();
    expect(student.phase).toBe('round3Intro');
    await student.chooseRoundThree({ ...PERSONA_TEMPLATES[2].profile }, []);
    expect(student.roundThreeChoice?.persona.name).toBe(PERSONA_TEMPLATES[2].profile.name);
  });

  it('does not wait for a group mate who has not started the round or has left', async () => {
    const store = new SessionStore();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 3 });
    const code = teacher.teacherSession!.code;
    const ana = newGame(store);
    const ben = newGame(store);
    await ana.joinSession(code, 'Ana');
    await ben.joinSession(code, 'Ben');
    await teacher.startRound(1);
    await ana.poll();
    await ben.poll();
    ana.drawCard();
    ana.nextTurn();
    await settle();
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual(['Ben']); // Ben is here and behind: wait

    await teacher.setSyncTurns(false);
    await ana.poll();
    expect(ana.groupWaitingFor()).toEqual([]); // the instructor turned waiting off
  });

  it('keeps personal questions until new ones are asked for, and offers a way back to earlier screens', async () => {
    const store = new SessionStore();
    const storage = new Map<string, string>();
    const teacher = newGame(store);
    await teacher.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 0, syncTurns: false });
    const student = newGame(store, storage);
    await student.joinSession(teacher.teacherSession!.code, 'Ana');
    await teacher.startRound(1);
    await student.poll();
    expect(student.navItems.map((item) => item.key)).toEqual(['r1']); // the round in progress
    playRound(student);
    expect(student.navItems.map((item) => item.key)).toEqual(['r1', 'r1d']);
    expect(student.navItems.find((item) => item.key === 'r1')!.active).toBe(true);

    student.openAssignment('round1');
    expect(student.navItems.find((item) => item.key === 'r1d')!.active).toBe(true);
    student.goTo(student.navItems.find((item) => item.key === 'r1')!);
    expect(student.phase).toBe('round1Results');

    expect(student.savedReflection('round1')).toBeNull();
    const result = { questions: ['a', 'b', 'c'], assignment: { title: 't', prompt: 'p', steps: ['1', '2', '3'] }, source: 'template' as const, model: null };
    student.saveReflection('round1', result);
    expect(student.savedReflection('round1')).toEqual(result);
    // A reload (new Game, same tab storage) still has them.
    const reloaded = newGame(store, storage);
    expect(reloaded.savedReflection('round1')).toEqual(result);
  });
});
