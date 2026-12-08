import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  ApiErrorCode,
  ClassEntry,
  GroupInfo,
  CreatedSession,
  CreateSessionInput,
  JoinedPlayer,
  PlayerRoundView,
  PlayerView,
  RedrawRequest,
  RoundAssignment,
  RoundProgress,
  SessionState,
  SessionStatus,
  TeacherView,
} from '../src/shared/api';
import { isValidPersona, type PersonaProfile } from '../src/engine/Persona';
import { GIVE_UP_PATHS, MAX_GIVE_UPS } from '../src/data/givingUp';
import type { RoundAction, RoundNumber } from '../src/engine/types';

/** An error the HTTP layer turns into a JSON response with a status code. */
export class SessionError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly httpStatus = 400,
  ) {
    super(message);
  }
}

interface PlayerRecord {
  id: string;
  token: string;
  name: string;
  joinedAt: number;
  /** Group number, set when Round 1 opens (or when someone joins late). */
  group?: number;
  /** Last time this student's app asked the server for news (not saved to disk). */
  lastSeen?: number;
  rounds: Partial<Record<RoundNumber, RoundAssignment & { progress: RoundProgress | null }>>;
}

interface SessionRecord {
  code: string;
  teacherKey: string;
  createdAt: number;
  state: SessionState;
  maxStudents: number;
  joinLocked: boolean;
  redrawMode: SessionStatus['redrawMode'];
  redrawBudget: number;
  totalTurns: number;
  /** Older saved sessions have no groups: groupSize 0 and no turn syncing. */
  groupSize?: number;
  syncTurns?: boolean;
  players: PlayerRecord[];
  redrawRequests: RedrawRequest[];
}

export interface SessionStoreOptions {
  /** JSON file used to survive a server restart. Omit for a purely in-memory store (tests). */
  persistPath?: string;
  now?: () => number;
  round1StartingWealth?: number;
  round2StartingWealths?: readonly number[];
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I, easy to read aloud
const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIONS = 200;
const ONLINE_WINDOW_MS = 20_000;

/**
 * All class sessions, kept in memory and mirrored to a JSON file.
 * It contains the rules of the classroom: who may join (key, capacity, lock), which round is open,
 * and who may redraw. It knows nothing about HTTP so it can be tested directly.
 */
export class SessionStore {
  private sessions = new Map<string, SessionRecord>();
  private saveTimer: NodeJS.Timeout | null = null;
  private readonly now: () => number;
  private readonly round1StartingWealth: number;
  private readonly round2StartingWealths: readonly number[];

  constructor(private readonly options: SessionStoreOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.round1StartingWealth = options.round1StartingWealth ?? 10_000;
    this.round2StartingWealths = options.round2StartingWealths ?? [2_000, 5_000, 10_000, 15_000, 25_000, 40_000];
    this.load();
  }

  // ----- Instructor: create and control -----

  createSession(input: CreateSessionInput): CreatedSession {
    const maxStudents = Math.floor(Number(input.maxStudents));
    if (!Number.isFinite(maxStudents) || maxStudents < 1 || maxStudents > 60) {
      throw new SessionError('BAD_REQUEST', 'Class size must be between 1 and 60.');
    }
    if (!['off', 'approval', 'oneFree'].includes(input.redrawMode)) {
      throw new SessionError('BAD_REQUEST', 'Unknown redraw mode.');
    }
    const totalTurns = input.totalTurns === undefined ? 4 : Math.floor(Number(input.totalTurns));
    if (!Number.isFinite(totalTurns) || totalTurns < 3 || totalTurns > 8) {
      throw new SessionError('BAD_REQUEST', 'Number of turns must be between 3 and 8.');
    }

    const groupSize = input.groupSize === undefined ? 4 : Math.floor(Number(input.groupSize));
    if (!Number.isFinite(groupSize) || (groupSize !== 0 && (groupSize < 2 || groupSize > 12))) {
      throw new SessionError('BAD_REQUEST', 'Group size must be 0 (one group) or between 2 and 12.');
    }

    let code: string;
    if (input.customCode && input.customCode.trim()) {
      code = SessionStore.normalizeCode(input.customCode);
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        throw new SessionError('BAD_REQUEST', 'The access code needs 4 to 12 letters or numbers.');
      }
      if (this.sessions.has(code)) throw new SessionError('CODE_TAKEN', 'That access code is already in use.');
    } else {
      code = this.generateCode();
    }

    const teacherKey = randomBytes(9).toString('base64url');
    this.sessions.set(code, {
      code,
      teacherKey,
      createdAt: this.now(),
      state: 'lobby',
      maxStudents,
      joinLocked: false,
      redrawMode: input.redrawMode,
      redrawBudget: 1,
      totalTurns,
      groupSize,
      syncTurns: input.syncTurns !== false,
      players: [],
      redrawRequests: [],
    });
    this.scheduleSave();
    return { code, teacherKey };
  }

  /** Opens a round for everybody. Round 2 hands every student an unequal starting wealth. */
  startRound(code: string, teacherKey: string, round: RoundNumber): SessionStatus {
    const session = this.requireTeacherSession(code, teacherKey);
    if (round === 1) {
      if (session.state !== 'lobby') throw new SessionError('BAD_REQUEST', 'Round 1 has already started.');
      session.state = 'round1';
      this.assignGroups(session);
    } else if (round === 2) {
      if (session.state !== 'round1') throw new SessionError('BAD_REQUEST', 'Open Round 2 after Round 1.');
      session.state = 'round2';
      session.joinLocked = true;
      this.assignRoundTwo(session);
    } else {
      // Round 3 starts with every student building a persona; their money and seed are given once they choose.
      if (session.state !== 'round2') throw new SessionError('BAD_REQUEST', 'Open Round 3 after Round 2.');
      session.state = 'round3';
      session.joinLocked = true;
    }
    this.scheduleSave();
    return this.statusOf(session);
  }

  closeSession(code: string, teacherKey: string): SessionStatus {
    const session = this.requireTeacherSession(code, teacherKey);
    session.state = 'closed';
    session.joinLocked = true;
    this.scheduleSave();
    return this.statusOf(session);
  }

  setJoinLocked(code: string, teacherKey: string, locked: boolean): SessionStatus {
    const session = this.requireTeacherSession(code, teacherKey);
    session.joinLocked = locked;
    this.scheduleSave();
    return this.statusOf(session);
  }

  /** Turns "the group draws each turn together" on or off while the session is running. */
  setSyncTurns(code: string, teacherKey: string, enabled: boolean): SessionStatus {
    const session = this.requireTeacherSession(code, teacherKey);
    session.syncTurns = enabled;
    this.scheduleSave();
    return this.statusOf(session);
  }

  /** Removes a student (for example someone who joined by mistake) and frees the seat and the name. */
  kickPlayer(code: string, teacherKey: string, playerId: string): void {
    const session = this.requireTeacherSession(code, teacherKey);
    session.players = session.players.filter((player) => player.id !== playerId);
    session.redrawRequests = session.redrawRequests.filter((request) => request.playerId !== playerId);
    this.scheduleSave();
  }

  decideRedraw(code: string, teacherKey: string, requestId: string, approve: boolean): RedrawRequest {
    const session = this.requireTeacherSession(code, teacherKey);
    const request = session.redrawRequests.find((item) => item.id === requestId);
    if (!request) throw new SessionError('NOT_FOUND', 'Redraw request not found.', 404);
    if (request.status !== 'pending') throw new SessionError('BAD_REQUEST', 'This request was already answered.');
    request.status = approve ? 'approved' : 'denied';
    this.scheduleSave();
    return request;
  }

  teacherView(code: string, teacherKey: string): TeacherView {
    const session = this.requireTeacherSession(code, teacherKey);
    return {
      status: this.statusOf(session),
      players: session.players.map((player) => ({
        id: player.id,
        name: player.name,
        joinedAt: player.joinedAt,
        rounds: player.rounds,
        group: player.group ?? null,
      })),
      redrawRequests: session.redrawRequests,
    };
  }

  // ----- Student: join, play, poll -----

  /** Anyone can ask whether a code exists (used for the friendly error on the join screen). */
  publicStatus(code: string): SessionStatus {
    return this.statusOf(this.requireSession(code));
  }

  join(code: string, rawName: string): JoinedPlayer {
    const session = this.requireSession(code);
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (name.length < 1 || name.length > 24) {
      throw new SessionError('NAME_INVALID', 'Display name must be 1 to 24 characters.');
    }
    if (session.state === 'closed' || session.state === 'round2' || session.state === 'round3') {
      throw new SessionError('JOIN_CLOSED', 'This session is no longer accepting students.');
    }
    if (session.joinLocked) throw new SessionError('JOIN_LOCKED', 'Joining is locked by the instructor.');
    if (session.players.length >= session.maxStudents) {
      throw new SessionError('SESSION_FULL', `This session is full (${session.maxStudents} students).`);
    }
    if (session.players.some((player) => player.name.toLowerCase() === name.toLowerCase())) {
      throw new SessionError('NAME_TAKEN', 'That display name is already taken. Add an initial or number.');
    }

    const player: PlayerRecord = {
      id: randomBytes(6).toString('hex'),
      token: randomBytes(12).toString('base64url'),
      name,
      joinedAt: this.now(),
      rounds: {
        1: { seed: randomInt(1, 2 ** 31 - 1), startingWealth: this.round1StartingWealth, progress: null },
      },
    };
    session.players.push(player);
    if (session.state === 'round1') player.group = this.lateGroup(session, player);
    this.scheduleSave();
    return { playerId: player.id, token: player.token, name };
  }

  playerView(code: string, playerId: string, token: string): PlayerView {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    player.lastSeen = this.now();
    const classTrajectories: PlayerView['classTrajectories'] = { 1: [], 2: [], 3: [] };
    for (const round of [1, 2, 3] as RoundNumber[]) {
      classTrajectories[round] = session.players
        .map((other): ClassEntry | null => {
          const progress = other.rounds[round]?.progress;
          return progress && progress.trajectory.length > 0
            ? { name: other.name, self: other.id === player.id, group: other.group ?? null, trajectory: progress.trajectory }
            : null;
        })
        .filter((entry): entry is ClassEntry => entry !== null);
    }
    const latest = [...session.redrawRequests].reverse().find((request) => request.playerId === player.id);
    return {
      status: this.statusOf(session),
      me: { id: player.id, name: player.name, rounds: player.rounds },
      redrawRequest: latest && !latest.consumed ? latest : null,
      classTrajectories,
      group: this.groupInfoOf(session, player),
    };
  }

  /** Saves a student's progress. Only the round that is open can be written. */
  saveProgress(code: string, playerId: string, token: string, round: RoundNumber, progress: RoundProgress): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    const assignment = player.rounds[round];
    if (!assignment) throw new SessionError('ROUND_NOT_OPEN', 'This round has not been assigned to you yet.');
    if (SessionStore.stateAllowsRound(session.state, round) === false) {
      throw new SessionError('ROUND_NOT_OPEN', 'This round is not open.');
    }
    const valid =
      Array.isArray(progress.actions) &&
      progress.actions.length <= MAX_ACTIONS &&
      progress.actions.every((action) => (['draw', 'redraw', 'next'] as RoundAction[]).includes(action)) &&
      Array.isArray(progress.trajectory) &&
      progress.trajectory.length <= session.totalTurns + 1 &&
      progress.trajectory.every((value) => Number.isFinite(value)) &&
      Array.isArray(progress.cards) &&
      Array.isArray(progress.redraws);
    if (!valid) throw new SessionError('BAD_REQUEST', 'Invalid progress data.');
    assignment.progress = {
      actions: progress.actions,
      trajectory: progress.trajectory,
      cards: progress.cards.slice(0, session.totalTurns),
      redraws: progress.redraws.slice(0, 10),
      done: Boolean(progress.done),
    };
    this.scheduleSave();
  }

  /** Round 2: the student draws their starting money, which lets their group see the amount. */
  revealStart(code: string, playerId: string, token: string, round: RoundNumber): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    const assignment = player.rounds[round];
    if (!assignment) throw new SessionError('ROUND_NOT_OPEN', 'This round has not been assigned to you yet.');
    assignment.revealed = true;
    this.scheduleSave();
  }

  /**
   * Round 3: the student's persona and the paths they give up. The server checks them against the
   * same limits as the game (a persona cannot hand out free money; at most three known paths), then
   * hands out the seed and the persona's starting money. It can only be chosen once.
   */
  chooseRoundThree(code: string, playerId: string, token: string, persona: PersonaProfile, paths: string[]): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    if (session.state !== 'round3') throw new SessionError('ROUND_NOT_OPEN', 'Round 3 is not open.');
    if (player.rounds[3]) throw new SessionError('BAD_REQUEST', 'You already chose your persona for Round 3.');
    if (!isValidPersona(persona)) throw new SessionError('BAD_REQUEST', 'That persona is not allowed.');
    const known = new Set(GIVE_UP_PATHS.map((path) => path.id));
    if (!Array.isArray(paths) || paths.length > MAX_GIVE_UPS || new Set(paths).size !== paths.length || !paths.every((id) => known.has(id))) {
      throw new SessionError('BAD_REQUEST', `Choose at most ${MAX_GIVE_UPS} different paths from the list.`);
    }
    player.rounds[3] = { seed: randomInt(1, 2 ** 31 - 1), startingWealth: persona.startingWealth, persona, paths: [...paths], progress: null };
    this.scheduleSave();
  }

  /**
   * A student plays a round again: new seed, empty progress (their old line leaves the class chart).
   * The starting money stays, and Round 3 goes back to choosing a persona and what to give up.
   */
  redoRound(code: string, playerId: string, token: string, round: RoundNumber): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    const assignment = player.rounds[round];
    if (!assignment) throw new SessionError('ROUND_NOT_OPEN', 'This round has not been assigned to you yet.');
    if (SessionStore.stateAllowsRound(session.state, round) === false || session.state === 'closed') {
      throw new SessionError('ROUND_NOT_OPEN', 'This round is not open.');
    }
    if (round === 3) delete player.rounds[3];
    else player.rounds[round] = { ...assignment, seed: randomInt(1, 2 ** 31 - 1), progress: null };
    this.scheduleSave();
  }

  /** A student asks the instructor to approve a redraw. */
  requestRedraw(
    code: string,
    playerId: string,
    token: string,
    input: { round: RoundNumber; turn: number; cardText: string; reason: string; note: string },
  ): RedrawRequest {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    if (session.redrawMode !== 'approval') {
      throw new SessionError('REDRAW_NOT_ALLOWED', 'Redraw requests are not used in this session.');
    }
    const mine = session.redrawRequests.filter(
      (request) => request.playerId === player.id && request.round === input.round,
    );
    if (mine.some((request) => request.status === 'pending')) {
      throw new SessionError('REDRAW_NOT_ALLOWED', 'You already have a request waiting for the instructor.');
    }
    // No count limit in approval mode: the instructor decides every request, and the dashboard shows the total.
    const request: RedrawRequest = {
      id: randomBytes(5).toString('hex'),
      playerId: player.id,
      playerName: player.name,
      round: input.round,
      turn: input.turn,
      cardText: String(input.cardText).slice(0, 200),
      reason: String(input.reason).slice(0, 80),
      note: String(input.note ?? '').slice(0, 300),
      status: 'pending',
      createdAt: this.now(),
      consumed: false,
    };
    session.redrawRequests.push(request);
    this.scheduleSave();
    return request;
  }

  /** The student's app tells the server it has handled the answer (applied it or seen the denial). */
  acknowledgeRedraw(code: string, playerId: string, token: string, requestId: string): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    const request = session.redrawRequests.find((item) => item.id === requestId && item.playerId === player.id);
    if (!request) throw new SessionError('NOT_FOUND', 'Redraw request not found.', 404);
    // Acknowledging a request that is still waiting withdraws it ("keep this card").
    if (request.status === 'pending') request.status = 'denied';
    request.consumed = true;
    this.scheduleSave();
  }

  /** Writes the file right away (used on shutdown and in tests). */
  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.options.persistPath) return;
    mkdirSync(dirname(this.options.persistPath), { recursive: true });
    writeFileSync(this.options.persistPath, JSON.stringify([...this.sessions.values()]));
  }

  // ----- Internals -----

  private statusOf(session: SessionRecord): SessionStatus {
    return {
      code: session.code,
      state: session.state,
      maxStudents: session.maxStudents,
      joinedCount: session.players.length,
      joinLocked: session.joinLocked,
      redrawMode: session.redrawMode,
      redrawBudget: session.redrawBudget,
      totalTurns: session.totalTurns,
      groupSize: session.groupSize ?? 0,
      syncTurns: session.syncTurns ?? false,
    };
  }

  /** Deals the students who are in the lobby into evenly sized random groups. */
  private assignGroups(session: SessionRecord): void {
    const size = session.groupSize ?? 0;
    const order = session.players.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const groups = size === 0 ? 1 : Math.max(1, Math.ceil(order.length / size));
    order.forEach((playerIndex, position) => {
      session.players[playerIndex].group = (position % groups) + 1;
    });
  }

  /** Someone joins after Round 1 opened: the smallest group with a free seat, or a new group. */
  private lateGroup(session: SessionRecord, newcomer: PlayerRecord): number {
    const size = session.groupSize ?? 0;
    if (size === 0) return 1;
    const counts = new Map<number, number>();
    for (const other of session.players) {
      if (other !== newcomer && other.group) counts.set(other.group, (counts.get(other.group) ?? 0) + 1);
    }
    const open = [...counts.entries()].filter(([, count]) => count < size).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    if (open.length > 0) return open[0][0];
    return Math.max(0, ...counts.keys()) + 1;
  }

  private groupInfoOf(session: SessionRecord, player: PlayerRecord): GroupInfo | null {
    if (!player.group) return null;
    const members = session.players.filter((other) => other.group === player.group);
    return {
      number: player.group,
      members: members.map((other) => {
        const turnsDone: GroupInfo['members'][number]['turnsDone'] = {};
        const revealedStart: GroupInfo['members'][number]['revealedStart'] = {};
        for (const round of [1, 2, 3] as RoundNumber[]) {
          const assignment = other.rounds[round];
          if (!assignment) continue;
          turnsDone[round] = assignment.progress?.actions.filter((action) => action === 'next').length ?? 0;
          if (assignment.revealed) revealedStart[round] = assignment.startingWealth;
        }
        const online = other.id === player.id || this.now() - (other.lastSeen ?? 0) < ONLINE_WINDOW_MS;
        return { name: other.name, self: other.id === player.id, online, turnsDone, revealedStart };
      }),
    };
  }

  private static stateAllowsRound(state: SessionState, round: RoundNumber): boolean {
    if (state === 'closed') return true; // let students finish and still save
    if (round === 1) return state === 'round1' || state === 'round2' || state === 'round3';
    if (round === 2) return state === 'round2' || state === 'round3';
    return state === 'round3';
  }

  private static normalizeCode(code: string): string {
    return code.trim().toUpperCase().replace(/\s+/g, '');
  }

  private requireSession(code: string): SessionRecord {
    const session = this.sessions.get(SessionStore.normalizeCode(code));
    if (!session) throw new SessionError('SESSION_NOT_FOUND', 'No session with that access code.', 404);
    return session;
  }

  private requireTeacherSession(code: string, teacherKey: string): SessionRecord {
    const session = this.requireSession(code);
    if (!SessionStore.safeEqual(session.teacherKey, teacherKey)) {
      throw new SessionError('BAD_TEACHER_KEY', 'The instructor key is not correct.', 403);
    }
    return session;
  }

  private requirePlayer(session: SessionRecord, playerId: string, token: string): PlayerRecord {
    const player = session.players.find((item) => item.id === playerId);
    if (!player || !SessionStore.safeEqual(player.token, token)) {
      throw new SessionError('BAD_TOKEN', 'You are not part of this session (you may have been removed).', 403);
    }
    return player;
  }

  private static safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    return left.length === right.length && timingSafeEqual(left, right);
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.sessions.has(code)) return code;
    }
    throw new SessionError('BAD_REQUEST', 'Could not generate a free access code. Try again.');
  }

  /**
   * Round 2: spread the preset starting amounts evenly over the class, then shuffle,
   * so every class gets a mix of low and high starts (not a lucky random clump).
   */
  private assignRoundTwo(session: SessionRecord): void {
    const amounts: number[] = [];
    for (let i = 0; i < session.players.length; i += 1) {
      amounts.push(this.round2StartingWealths[i % this.round2StartingWealths.length]);
    }
    for (let i = amounts.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [amounts[i], amounts[j]] = [amounts[j], amounts[i]];
    }
    session.players.forEach((player, index) => {
      player.rounds[2] = { seed: randomInt(1, 2 ** 31 - 1), startingWealth: amounts[index], progress: null };
    });
  }

  private load(): void {
    const path = this.options.persistPath;
    if (!path || !existsSync(path)) return;
    try {
      const saved = JSON.parse(readFileSync(path, 'utf8')) as SessionRecord[];
      const cutoff = this.now() - SESSION_LIFETIME_MS;
      for (const session of saved) {
        if (session.createdAt >= cutoff) this.sessions.set(session.code, session);
      }
    } catch {
      // A damaged file should not stop the server; start empty.
    }
  }

  private scheduleSave(): void {
    if (!this.options.persistPath || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), 500);
  }
}

export type { PlayerRoundView };
