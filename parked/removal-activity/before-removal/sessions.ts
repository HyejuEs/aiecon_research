import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  ApiErrorCode,
  ClassEntry,
  ClassRemovalEntry,
  RemovalChoice,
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
  rounds: Partial<Record<RoundNumber, RoundAssignment & { progress: RoundProgress | null }>>;
  /** Answers in the optional "remove one card" activity (older saved files do not have this). */
  removals?: Partial<Record<RoundNumber, RemovalChoice>>;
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
  removalRound?: RoundNumber | null;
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
    } else {
      if (session.state !== 'round1') throw new SessionError('BAD_REQUEST', 'Open Round 2 after Round 1.');
      session.state = 'round2';
      session.joinLocked = true;
      this.assignRoundTwo(session);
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

  /** Opens the optional "remove one card" activity for a round, or closes it with null. */
  setRemovalRound(code: string, teacherKey: string, round: RoundNumber | null): SessionStatus {
    const session = this.requireTeacherSession(code, teacherKey);
    if (round !== null) {
      if (round !== 1 && round !== 2) throw new SessionError('BAD_REQUEST', 'Round must be 1 or 2.');
      const reached = round === 1 ? session.state !== 'lobby' : session.state === 'round2' || session.state === 'closed';
      if (!reached) throw new SessionError('ROUND_NOT_OPEN', 'That round has not been played yet.');
    }
    session.removalRound = round;
    this.scheduleSave();
    return this.statusOf(session);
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
        removals: player.removals ?? {},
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
    if (session.state === 'closed' || session.state === 'round2') {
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
    this.scheduleSave();
    return { playerId: player.id, token: player.token, name };
  }

  playerView(code: string, playerId: string, token: string): PlayerView {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    const classTrajectories: PlayerView['classTrajectories'] = { 1: [], 2: [] };
    for (const round of [1, 2] as RoundNumber[]) {
      classTrajectories[round] = session.players
        .map((other): ClassEntry | null => {
          const progress = other.rounds[round]?.progress;
          return progress && progress.trajectory.length > 0
            ? { name: other.name, self: other.id === player.id, trajectory: progress.trajectory }
            : null;
        })
        .filter((entry): entry is ClassEntry => entry !== null);
    }
    const removalRound = session.removalRound ?? null;
    const mine = removalRound ? player.removals?.[removalRound] : undefined;
    const classRemovals: ClassRemovalEntry[] =
      removalRound && mine
        ? session.players
            .map((other): ClassRemovalEntry | null => {
              const choice = other.removals?.[removalRound];
              return choice ? { self: other.id === player.id, choice } : null;
            })
            .filter((entry): entry is ClassRemovalEntry => entry !== null)
        : [];
    const latest = [...session.redrawRequests].reverse().find((request) => request.playerId === player.id);
    return {
      status: this.statusOf(session),
      me: { id: player.id, name: player.name, rounds: player.rounds },
      redrawRequest: latest && !latest.consumed ? latest : null,
      classTrajectories,
      classRemovals,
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

  /** Saves (or replaces) a student's answer while the activity is open for that round. */
  submitRemoval(code: string, playerId: string, token: string, choice: RemovalChoice): void {
    const session = this.requireSession(code);
    const player = this.requirePlayer(session, playerId, token);
    if (session.removalRound !== choice.round) {
      throw new SessionError('ROUND_NOT_OPEN', 'The remove-one-card activity is not open for that round.');
    }
    const progress = player.rounds[choice.round]?.progress;
    if (!progress?.done) throw new SessionError('ROUND_NOT_OPEN', 'Finish that round first.');
    const length = session.totalTurns + 1;
    const numbers = (values: unknown): values is number[] =>
      Array.isArray(values) && values.length === length && values.every((value) => Number.isFinite(value));
    const valid =
      Number.isInteger(choice.turn) &&
      choice.turn >= 1 &&
      choice.turn <= session.totalTurns &&
      numbers(choice.trajectoryBefore) &&
      numbers(choice.trajectoryAfter) &&
      Array.isArray(choice.droppedTexts) &&
      Number.isFinite(choice.cardChange);
    if (!valid) throw new SessionError('BAD_REQUEST', 'Invalid removal data.');
    player.removals = {
      ...(player.removals ?? {}),
      [choice.round]: {
        round: choice.round,
        turn: choice.turn,
        cardText: String(choice.cardText).slice(0, 200),
        category: choice.category,
        lens: choice.lens,
        cardChange: choice.cardChange,
        trajectoryBefore: choice.trajectoryBefore,
        trajectoryAfter: choice.trajectoryAfter,
        droppedTexts: choice.droppedTexts.slice(0, 6).map((text) => String(text).slice(0, 200)),
        note: String(choice.note ?? '').slice(0, 400),
      },
    };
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
    if (mine.filter((request) => request.status !== 'denied').length >= session.redrawBudget) {
      throw new SessionError('REDRAW_NOT_ALLOWED', 'You have used your redraw for this round.');
    }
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
      removalRound: session.removalRound ?? null,
    };
  }

  private static stateAllowsRound(state: SessionState, round: RoundNumber): boolean {
    if (state === 'closed') return true; // let students finish and still save
    if (round === 1) return state === 'round1' || state === 'round2';
    return state === 'round2';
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
