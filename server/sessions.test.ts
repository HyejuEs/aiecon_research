import { describe, expect, it } from 'vitest';
import { SessionError, SessionStore } from './sessions';
import { PERSONA_TEMPLATES } from '../src/engine/Persona';
import type { RoundProgress } from '../src/shared/api';

const progress = (overrides: Partial<RoundProgress> = {}): RoundProgress => ({
  actions: ['draw'],
  trajectory: [10_000, 12_000],
  cards: [],
  redraws: [],
  done: false,
  ...overrides,
});

const codeOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    if (error instanceof SessionError) return error.code;
    throw error;
  }
  return 'NO_ERROR';
};

function makeSession(overrides: Partial<Parameters<SessionStore['createSession']>[0]> = {}) {
  const store = new SessionStore();
  const { code, teacherKey } = store.createSession({ maxStudents: 3, redrawMode: 'approval', ...overrides });
  return { store, code, teacherKey };
}

describe('joining', () => {
  it('needs the exact access code', () => {
    const { store } = makeSession();
    expect(codeOf(() => store.join('WRONG1', 'Ana'))).toBe('SESSION_NOT_FOUND');
  });

  it('accepts the code in any case and with spaces', () => {
    const { store, code } = makeSession();
    expect(store.join(` ${code.toLowerCase()} `, 'Ana').name).toBe('Ana');
  });

  it('stops at the maximum number of students', () => {
    const { store, code } = makeSession();
    ['A', 'B', 'C'].forEach((name) => store.join(code, name));
    expect(codeOf(() => store.join(code, 'D'))).toBe('SESSION_FULL');
    expect(store.publicStatus(code).joinedCount).toBe(3);
  });

  it('rejects duplicate names (case-insensitive) and empty names', () => {
    const { store, code } = makeSession();
    store.join(code, 'Ana');
    expect(codeOf(() => store.join(code, 'ana'))).toBe('NAME_TAKEN');
    expect(codeOf(() => store.join(code, '   '))).toBe('NAME_INVALID');
  });

  it('can be locked by the instructor and unlocked again', () => {
    const { store, code, teacherKey } = makeSession();
    store.setJoinLocked(code, teacherKey, true);
    expect(codeOf(() => store.join(code, 'Ana'))).toBe('JOIN_LOCKED');
    store.setJoinLocked(code, teacherKey, false);
    expect(store.join(code, 'Ana').playerId).toBeTruthy();
  });

  it('frees the seat and the name when the instructor removes a student', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 1 });
    const ana = store.join(code, 'Ana');
    store.kickPlayer(code, teacherKey, ana.playerId);
    expect(store.join(code, 'Ana').name).toBe('Ana');
    expect(codeOf(() => store.playerView(code, ana.playerId, ana.token))).toBe('BAD_TOKEN');
  });

  it('supports a custom code and refuses a duplicate or short one', () => {
    const store = new SessionStore();
    expect(store.createSession({ maxStudents: 5, redrawMode: 'off', customCode: 'econ101' }).code).toBe('ECON101');
    expect(codeOf(() => store.createSession({ maxStudents: 5, redrawMode: 'off', customCode: 'ECON101' }))).toBe('CODE_TAKEN');
    expect(codeOf(() => store.createSession({ maxStudents: 5, redrawMode: 'off', customCode: 'ab' }))).toBe('BAD_REQUEST');
  });

  it('validates class size and redraw mode', () => {
    const store = new SessionStore();
    expect(codeOf(() => store.createSession({ maxStudents: 0, redrawMode: 'off' }))).toBe('BAD_REQUEST');
    expect(codeOf(() => store.createSession({ maxStudents: 100, redrawMode: 'off' }))).toBe('BAD_REQUEST');
    expect(codeOf(() => store.createSession({ maxStudents: 5, redrawMode: 'free-for-all' as never }))).toBe('BAD_REQUEST');
  });
});

describe('instructor key and rounds', () => {
  it('protects the dashboard and the controls with the instructor key', () => {
    const { store, code } = makeSession();
    expect(codeOf(() => store.teacherView(code, 'nope'))).toBe('BAD_TEACHER_KEY');
    expect(codeOf(() => store.startRound(code, 'nope', 1))).toBe('BAD_TEACHER_KEY');
  });

  it('opens rounds in order and closes joining for Round 2', () => {
    const { store, code, teacherKey } = makeSession();
    store.join(code, 'Ana');
    expect(codeOf(() => store.startRound(code, teacherKey, 2))).toBe('BAD_REQUEST');
    store.startRound(code, teacherKey, 1);
    store.join(code, 'Late'); // late joiners are fine during Round 1
    store.startRound(code, teacherKey, 2);
    expect(codeOf(() => store.join(code, 'TooLate'))).toBe('JOIN_CLOSED');
  });

  it('gives every student an unequal Round 2 start that spreads the preset amounts', () => {
    const store = new SessionStore({ round2StartingWealths: [1000, 9000] });
    const { code, teacherKey } = store.createSession({ maxStudents: 4, redrawMode: 'off' });
    const players = ['A', 'B', 'C', 'D'].map((name) => store.join(code, name));
    store.startRound(code, teacherKey, 1);
    store.startRound(code, teacherKey, 2);
    const starts = players.map((player) => store.playerView(code, player.playerId, player.token).me.rounds[2]!.startingWealth);
    expect(starts.filter((value) => value === 1000)).toHaveLength(2);
    expect(starts.filter((value) => value === 9000)).toHaveLength(2);
  });

  it('gives each student their own seed so classmates do not get identical cards', () => {
    const { store, code } = makeSession({ maxStudents: 10 });
    const seeds = Array.from({ length: 6 }, (_, i) => {
      const player = store.join(code, `P${i}`);
      return store.playerView(code, player.playerId, player.token).me.rounds[1]!.seed;
    });
    expect(new Set(seeds).size).toBe(6);
  });
});

describe('progress and class view', () => {
  it('saves progress only for an open round and shows classmates by the name they typed', () => {
    const { store, code, teacherKey } = makeSession();
    const ana = store.join(code, 'Ana');
    const ben = store.join(code, 'Ben');
    expect(codeOf(() => store.saveProgress(code, ana.playerId, ana.token, 1, progress()))).toBe('ROUND_NOT_OPEN');
    store.startRound(code, teacherKey, 1);
    store.saveProgress(code, ana.playerId, ana.token, 1, progress());
    store.saveProgress(code, ben.playerId, ben.token, 1, progress({ trajectory: [10_000, 5_000] }));

    const view = store.playerView(code, ana.playerId, ana.token);
    expect(view.classTrajectories[1]).toHaveLength(2);
    expect(view.classTrajectories[1].filter((entry) => entry.self)).toHaveLength(1);
    expect(view.classTrajectories[1].map((entry) => entry.name)).toEqual(['Ana', 'Ben']); // names are shown to classmates
    expect(store.teacherView(code, teacherKey).players.map((p) => p.name)).toEqual(['Ana', 'Ben']);
  });

  it('rejects a wrong token and malformed progress', () => {
    const { store, code, teacherKey } = makeSession();
    const ana = store.join(code, 'Ana');
    store.startRound(code, teacherKey, 1);
    expect(codeOf(() => store.saveProgress(code, ana.playerId, 'bad', 1, progress()))).toBe('BAD_TOKEN');
    expect(codeOf(() => store.saveProgress(code, ana.playerId, ana.token, 1, progress({ trajectory: [1, 2, 3, 4, 5, 6, 7] })))).toBe('BAD_REQUEST');
    expect(codeOf(() => store.saveProgress(code, ana.playerId, ana.token, 1, progress({ actions: ['cheat' as never] })))).toBe('BAD_REQUEST');
  });
});

describe('redraw approval', () => {
  const ask = (store: SessionStore, code: string, who: { playerId: string; token: string }) =>
    store.requestRedraw(code, who.playerId, who.token, { round: 1, turn: 1, cardText: 'Card', reason: 'Impossible', note: '' });

  it('only works in approval mode', () => {
    const { store, code } = makeSession({ redrawMode: 'off' });
    const ana = store.join(code, 'Ana');
    expect(codeOf(() => ask(store, code, ana))).toBe('REDRAW_NOT_ALLOWED');
  });

  it('lets the instructor approve a report, and the student can report again as often as needed', () => {
    const { store, code, teacherKey } = makeSession();
    const ana = store.join(code, 'Ana');
    store.startRound(code, teacherKey, 1);
    const request = ask(store, code, ana);
    expect(codeOf(() => ask(store, code, ana))).toBe('REDRAW_NOT_ALLOWED'); // one is already waiting
    store.decideRedraw(code, teacherKey, request.id, true);
    expect(store.playerView(code, ana.playerId, ana.token).redrawRequest?.status).toBe('approved');
    store.acknowledgeRedraw(code, ana.playerId, ana.token, request.id);
    expect(store.playerView(code, ana.playerId, ana.token).redrawRequest).toBeNull();
    // The card that replaced it, a later turn, a later round: every report is a new decision for the instructor.
    for (const [round, turn] of [[1, 1], [1, 2], [1, 3], [1, 4]] as const) {
      const again = store.requestRedraw(code, ana.playerId, ana.token, { round, turn, cardText: 'Card', reason: 'x', note: '' });
      expect(again.status).toBe('pending');
      store.decideRedraw(code, teacherKey, again.id, true);
      store.acknowledgeRedraw(code, ana.playerId, ana.token, again.id);
    }
    expect(store.teacherView(code, teacherKey).redrawRequests.length).toBe(5);
  });

  it('a denied or withdrawn request does not use up the budget', () => {
    const { store, code, teacherKey } = makeSession();
    const ana = store.join(code, 'Ana');
    const first = ask(store, code, ana);
    store.decideRedraw(code, teacherKey, first.id, false);
    store.acknowledgeRedraw(code, ana.playerId, ana.token, first.id);
    const second = ask(store, code, ana);
    store.acknowledgeRedraw(code, ana.playerId, ana.token, second.id); // withdraw while waiting
    expect(ask(store, code, ana).status).toBe('pending');
  });

  it('cannot be decided twice', () => {
    const { store, code, teacherKey } = makeSession();
    const ana = store.join(code, 'Ana');
    const request = ask(store, code, ana);
    store.decideRedraw(code, teacherKey, request.id, true);
    expect(codeOf(() => store.decideRedraw(code, teacherKey, request.id, false))).toBe('BAD_REQUEST');
  });
});

describe('groups', () => {
  const join = (store: SessionStore, code: string, count: number) =>
    Array.from({ length: count }, (_, i) => store.join(code, `S${i + 1}`));
  const groupOf = (store: SessionStore, code: string, player: { playerId: string; token: string }) =>
    store.playerView(code, player.playerId, player.token).group!;

  it('splits the class into even groups of about the chosen size when Round 1 opens', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 20, groupSize: 4 });
    const players = join(store, code, 10);
    expect(store.playerView(code, players[0].playerId, players[0].token).group).toBeNull();
    store.startRound(code, teacherKey, 1);
    const sizes = new Map<number, number>();
    for (const player of players) {
      const group = groupOf(store, code, player);
      sizes.set(group.number, group.members.length);
    }
    expect([...sizes.keys()].sort()).toEqual([1, 2, 3]);
    expect([...sizes.values()].sort()).toEqual([3, 3, 4]);
  });

  it('puts everybody in one group when groups are off', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 20, groupSize: 0 });
    const players = join(store, code, 7);
    store.startRound(code, teacherKey, 1);
    expect(groupOf(store, code, players[0]).members).toHaveLength(7);
  });

  it('sends a late joiner to the smallest group with room, or opens a new one', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 20, groupSize: 2 });
    join(store, code, 4);
    store.startRound(code, teacherKey, 1);
    const late = store.join(code, 'Late');
    expect(groupOf(store, code, late).number).toBe(3);
    const later = store.join(code, 'Later');
    expect(groupOf(store, code, later).number).toBe(3);
  });

  it('only shows a group member its own group, and hides unrevealed Round 2 money', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 20, groupSize: 2 });
    const players = join(store, code, 4);
    store.startRound(code, teacherKey, 1);
    store.startRound(code, teacherKey, 2);
    const mine = groupOf(store, code, players[0]);
    expect(mine.members).toHaveLength(2);
    expect(mine.members.every((member) => member.revealedStart[2] === undefined)).toBe(true);
    store.revealStart(code, players[0].playerId, players[0].token, 2);
    const after = groupOf(store, code, players[0]).members.find((member) => member.self)!;
    expect(after.revealedStart[2]).toBeGreaterThan(0);
    const names = new Set(mine.members.map((member) => member.name));
    const other = players.find((player) => !names.has(store.playerView(code, player.playerId, player.token).me.name))!;
    expect(groupOf(store, code, other).number).not.toBe(mine.number);
  });

  it('counts finished turns per member and validates the group size', () => {
    const { store, code, teacherKey } = makeSession({ maxStudents: 5, groupSize: 3 });
    const [ana] = join(store, code, 3);
    store.startRound(code, teacherKey, 1);
    store.saveProgress(code, ana.playerId, ana.token, 1, progress({ actions: ['draw', 'next', 'draw'], trajectory: [10_000, 12_000, 9_000] }));
    expect(groupOf(store, code, ana).members.find((member) => member.self)!.turnsDone[1]).toBe(1);
    expect(codeOf(() => store.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 1 }))).toBe('BAD_REQUEST');
    expect(codeOf(() => store.createSession({ maxStudents: 5, redrawMode: 'off', groupSize: 13 }))).toBe('BAD_REQUEST');
  });
});

describe('Round 3: persona and giving things up', () => {
  const persona = { ...PERSONA_TEMPLATES[0].profile };
  const toRound3 = () => {
    const made = makeSession({ maxStudents: 5, groupSize: 0 });
    const ana = made.store.join(made.code, 'Ana');
    made.store.startRound(made.code, made.teacherKey, 1);
    made.store.startRound(made.code, made.teacherKey, 2);
    return { ...made, ana };
  };

  it('opens only after Round 2 and keeps joining closed', () => {
    const { store, code, teacherKey } = makeSession();
    store.join(code, 'Ana');
    store.startRound(code, teacherKey, 1);
    expect(codeOf(() => store.startRound(code, teacherKey, 3))).toBe('BAD_REQUEST');
    store.startRound(code, teacherKey, 2);
    store.startRound(code, teacherKey, 3);
    expect(store.publicStatus(code).state).toBe('round3');
    expect(codeOf(() => store.join(code, 'Late'))).toBe('JOIN_CLOSED');
  });

  it('gives the persona\'s money and a seed once the student has chosen, and only once', () => {
    const { store, code, teacherKey, ana } = toRound3();
    expect(codeOf(() => store.chooseRoundThree(code, ana.playerId, ana.token, persona, []))).toBe('ROUND_NOT_OPEN');
    store.startRound(code, teacherKey, 3);
    expect(store.playerView(code, ana.playerId, ana.token).me.rounds[3]).toBeUndefined();
    store.chooseRoundThree(code, ana.playerId, ana.token, persona, ['skip-college', 'stay-single']);
    const round = store.playerView(code, ana.playerId, ana.token).me.rounds[3]!;
    expect(round.startingWealth).toBe(persona.startingWealth);
    expect(round.paths).toEqual(['skip-college', 'stay-single']);
    expect(round.persona?.name).toBe(persona.name);
    expect(codeOf(() => store.chooseRoundThree(code, ana.playerId, ana.token, persona, []))).toBe('BAD_REQUEST');
  });

  it('refuses invented money, unknown paths, duplicates and too many paths', () => {
    const { store, code, teacherKey, ana } = toRound3();
    store.startRound(code, teacherKey, 3);
    const choose = (p: unknown, paths: string[]) => codeOf(() => store.chooseRoundThree(code, ana.playerId, ana.token, p as never, paths));
    expect(choose({ ...persona, startingWealth: 9_999_999 }, [])).toBe('BAD_REQUEST');
    expect(choose(persona, ['become-a-king'])).toBe('BAD_REQUEST');
    expect(choose(persona, ['no-home', 'no-home'])).toBe('BAD_REQUEST');
    expect(choose(persona, ['no-home', 'no-gig-work', 'no-business', 'no-children'])).toBe('BAD_REQUEST');
    expect(choose(persona, ['no-home', 'no-gig-work', 'no-business'])).toBe('NO_ERROR');
  });

  it('saves Round 3 progress only while Round 3 is open, and shows it in the class view', () => {
    const { store, code, teacherKey, ana } = toRound3();
    store.startRound(code, teacherKey, 3);
    store.chooseRoundThree(code, ana.playerId, ana.token, persona, []);
    store.saveProgress(code, ana.playerId, ana.token, 3, progress({ trajectory: [persona.startingWealth, persona.startingWealth + 1000] }));
    const view = store.playerView(code, ana.playerId, ana.token);
    expect(view.classTrajectories[3]).toHaveLength(1);
    expect(view.group?.members[0].turnsDone[3]).toBe(0);
  });
});

describe('group members who have left', () => {
  it('marks a member offline after 20 seconds without news, so the group never waits for them', () => {
    let now = 1_000_000;
    const store = new SessionStore({ now: () => now });
    const { code, teacherKey } = store.createSession({ maxStudents: 4, redrawMode: 'off', groupSize: 2 });
    const ana = store.join(code, 'Ana');
    const ben = store.join(code, 'Ben');
    store.startRound(code, teacherKey, 1);
    const benSeenByAna = () => store.playerView(code, ana.playerId, ana.token).group!.members.find((member) => !member.self)!;

    store.playerView(code, ben.playerId, ben.token); // Ben's app asks for news
    expect(benSeenByAna().online).toBe(true);
    now += 25_000;
    expect(benSeenByAna().online).toBe(false); // Ben closed the tab
    store.playerView(code, ben.playerId, ben.token);
    expect(benSeenByAna().online).toBe(true);
  });

  it('lets the instructor switch group waiting off and on during the session', () => {
    const { store, code, teacherKey } = makeSession({ groupSize: 2 });
    expect(store.publicStatus(code).syncTurns).toBe(true);
    expect(store.setSyncTurns(code, teacherKey, false).syncTurns).toBe(false);
    expect(codeOf(() => store.setSyncTurns(code, 'wrong', true))).toBe('BAD_TEACHER_KEY');
  });
});
