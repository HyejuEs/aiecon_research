import { ApiError, type PlayerCredentials, type SessionApi, type TeacherCredentials } from '../net/SessionApi';
import type {
  ClassRemovalEntry,
  CreateSessionInput,
  PlayerView,
  RedrawRequest,
  ReflectionFacts,
  ReflectionResult,
  RemovalChoice,
  RoundProgress,
  SessionStatus,
  TeacherView,
} from '../shared/api';
import { CardPool } from './CardPool';
import { ClassStatistics } from './ClassStatistics';
import { replayWithout } from './Counterfactual';
import { Deck } from './Deck';
import { Observable } from './Observable';
import { createRedrawPolicy, type RedrawDecision } from './RedrawPolicy';
import { Round } from './Round';
import { SeededRandom } from './SeededRandom';
import type { LogEntry, RoundNumber } from './types';

/** Which screen the app is on. The UI maps each phase to one screen. */
export type GamePhase =
  | 'join'
  | 'lobby'
  | 'round1'
  | 'round1Results'
  | 'round2Intro'
  | 'round2'
  | 'compare'
  | 'removal'
  | 'instructor';

export interface GameConfig {
  /** How often the app asks the server for news (ms). */
  pollIntervalMs: number;
}

/** Minimal storage the game needs to survive a page reload (sessionStorage in the browser). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STUDENT_KEY = 'aiecon.student';
const TEACHER_KEY = 'aiecon.teacher';

/** One student's line on the class chart or one row of the ranking table. */
export interface TrajectoryLine {
  label: string;
  /** [start, after T1, ...]; shorter than a full round while the student is still playing. */
  values: number[];
  self: boolean;
  done: boolean;
}

/** The "what if this card had not happened" answer for one card of a finished round. */
export interface RemovalPreview {
  turn: number;
  cardText: string;
  before: number[];
  after: number[];
  /** Later cards that disappeared too because they depended on the removed card. */
  droppedTexts: string[];
}

/** What the Discard & redraw button should do right now. */
export interface RedrawState {
  mode: SessionStatus['redrawMode'];
  decision: RedrawDecision;
  /** The instructor request for the card on screen, if any. */
  request: RedrawRequest | null;
}

/**
 * Top-level game controller (a facade over the engine and the class server).
 *
 * The student's own round runs here, in the browser, from a seed the server hands out. After every
 * action the progress is saved to the server, which is how the instructor sees the class live and
 * how a reload restores the round. The UI only calls these methods and reads the getters.
 */
export class Game extends Observable {
  private currentPhase: GamePhase = 'join';
  private phaseBeforeInstructor: GamePhase = 'join';
  private phaseBeforeRemoval: GamePhase = 'compare';

  private student: PlayerCredentials | null = null;
  private studentName = '';
  private playerView: PlayerView | null = null;

  private teacher: TeacherCredentials | null = null;
  private latestTeacherView: TeacherView | null = null;

  private readonly rounds = new Map<RoundNumber, Round>();
  private readonly deck: Deck;

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private refreshing = false;
  private connectionProblem = false;
  private booting = false;
  private readonly handledRedrawIds = new Set<string>();

  constructor(
    pool: CardPool,
    private readonly config: GameConfig,
    private readonly api: SessionApi,
    private readonly storage: KeyValueStorage | null = null,
  ) {
    super();
    this.deck = new Deck(pool.approvedCards());
  }

  // ----- Read-only view -----

  get phase(): GamePhase {
    return this.currentPhase;
  }

  /** True while the app checks whether a saved session can be restored. */
  get isStarting(): boolean {
    return this.booting;
  }

  /** True when the last request to the server failed (the UI shows a small banner). */
  get hasConnectionProblem(): boolean {
    return this.connectionProblem;
  }

  get displayName(): string {
    return this.studentName;
  }

  /** Latest session settings and counters, as seen by this student or instructor. */
  get sessionStatus(): SessionStatus | null {
    return this.teacher ? (this.latestTeacherView?.status ?? null) : (this.playerView?.status ?? null);
  }

  get totalTurns(): number {
    return this.sessionStatus?.totalTurns ?? 4;
  }

  getRound(roundNumber: RoundNumber): Round | null {
    return this.rounds.get(roundNumber) ?? null;
  }

  /** The round currently being played, or null on non-play screens. */
  get activeRound(): Round | null {
    if (this.currentPhase === 'round1') return this.getRound(1);
    if (this.currentPhase === 'round2') return this.getRound(2);
    return null;
  }

  /** The instructor has opened Round 2 and this student has been given a starting amount. */
  get canStartRoundTwo(): boolean {
    return this.rounds.has(2);
  }

  /**
   * Anonymous class numbers for a round, with the student's own line taken from the local round so
   * it is never a poll behind. Returns null until at least one line exists.
   */
  classStatistics(roundNumber: RoundNumber): ClassStatistics | null {
    const entries = this.playerView?.classTrajectories[roundNumber] ?? [];
    const lines = entries.filter((entry) => !entry.self).map((entry) => entry.trajectory);
    const mine = this.rounds.get(roundNumber)?.trajectory();
    if (mine) lines.push(mine);
    return lines.length === 0 ? null : new ClassStatistics(lines, this.totalTurns + 1);
  }

  /**
   * Everyone's line for a round, labeled with the display names students typed when joining
   * (the viewer's own line says "(you)"). The student's own line comes from the local round so it
   * is never a poll behind.
   */
  classLines(roundNumber: RoundNumber): TrajectoryLine[] {
    const entries = this.playerView?.classTrajectories[roundNumber] ?? [];
    const full = this.totalTurns + 1;
    const mine = this.rounds.get(roundNumber)?.trajectory();
    return entries.map((entry) => {
      const values = entry.self && mine ? mine : entry.trajectory;
      return {
        label: entry.self ? `${entry.name} (you)` : entry.name,
        values,
        self: entry.self,
        done: values.length >= full,
      };
    });
  }

  /** What the Discard & redraw button should do for the card on screen. */
  get redrawState(): RedrawState | null {
    const round = this.activeRound;
    const status = this.playerView?.status;
    if (!round || !status) return null;
    const request = this.playerView?.redrawRequest;
    const forThisCard =
      request && request.round === round.roundNumber && request.turn === round.currentTurn ? request : null;
    return { mode: status.redrawMode, decision: round.redrawDecision, request: forThisCard };
  }

  // ----- Instructor view -----

  /** Everyone's line for a round with real names (instructor only). */
  teacherLines(roundNumber: RoundNumber): TrajectoryLine[] {
    const full = this.totalTurns + 1;
    return (this.latestTeacherView?.players ?? [])
      .map((player) => ({
        label: player.name,
        values: player.rounds[roundNumber]?.progress?.trajectory ?? [],
        self: false,
        done: (player.rounds[roundNumber]?.progress?.trajectory.length ?? 0) >= full,
      }))
      .filter((line) => line.values.length > 0);
  }

  get teacherSession(): TeacherCredentials | null {
    return this.teacher;
  }

  get instructorView(): TeacherView | null {
    return this.latestTeacherView;
  }

  /** Class numbers from every student's saved progress (instructor only). */
  teacherStatistics(roundNumber: RoundNumber): ClassStatistics | null {
    const lines = (this.latestTeacherView?.players ?? [])
      .map((player) => player.rounds[roundNumber]?.progress?.trajectory ?? [])
      .filter((line) => line.length > 0);
    return lines.length === 0 ? null : new ClassStatistics(lines, this.totalTurns + 1);
  }

  // ----- Optional activity: remove one card -----

  /** Round the instructor has opened the "remove one card" activity for, or null. */
  get removalRound(): RoundNumber | null {
    return this.sessionStatus?.removalRound ?? null;
  }

  /** Everyone's answers (anonymous). Empty until this student has submitted their own. */
  get classRemovals(): readonly ClassRemovalEntry[] {
    return this.playerView?.classRemovals ?? [];
  }

  /** This student's own answer for the open activity, if they gave one. */
  get myRemoval(): RemovalChoice | null {
    return this.classRemovals.find((entry) => entry.self)?.choice ?? null;
  }

  /** The student can join the activity when it is open for a round they have finished. */
  get canOpenRemoval(): boolean {
    const round = this.removalRound;
    return round !== null && (this.rounds.get(round)?.isComplete ?? false);
  }

  openRemoval(): void {
    if (!this.canOpenRemoval) throw new Error('The remove-one-card activity is not open for you.');
    if (this.currentPhase !== 'removal') this.phaseBeforeRemoval = this.currentPhase;
    this.setPhase('removal');
  }

  closeRemoval(): void {
    this.setPhase(this.phaseBeforeRemoval);
  }

  /** Replays a finished round without the card played on `turn`. */
  previewRemoval(roundNumber: RoundNumber, turn: number): RemovalPreview | null {
    const round = this.rounds.get(roundNumber);
    const entry = round?.log.entryForTurn(turn);
    if (!round || !round.isComplete || !entry) return null;
    const result = replayWithout(round, this.deck, turn);
    return {
      turn,
      cardText: entry.cardText,
      before: round.trajectory(),
      after: result.trajectory,
      droppedTexts: result.droppedTurns
        .map((dropped) => round.log.entryForTurn(dropped)?.cardText)
        .filter((text): text is string => Boolean(text)),
    };
  }

  /** Sends this student's answer to the class. Can be called again to change the answer. */
  async submitRemoval(roundNumber: RoundNumber, turn: number, note: string): Promise<void> {
    const round = this.rounds.get(roundNumber);
    const entry = round?.log.entryForTurn(turn);
    const preview = this.previewRemoval(roundNumber, turn);
    if (!this.student || !round || !entry || !preview) return;
    await this.api.submitRemoval(this.student, {
      round: roundNumber,
      turn,
      cardText: entry.cardText,
      category: entry.category,
      lens: entry.lens,
      cardChange: entry.wealthAfter - entry.wealthBefore,
      trajectoryBefore: preview.before,
      trajectoryAfter: preview.after,
      droppedTexts: preview.droppedTexts,
      note: note.trim(),
    });
    await this.refreshStudent();
  }

  async setRemovalRound(round: RoundNumber | null): Promise<void> {
    await this.requireTeacher((teacher) => this.api.setRemovalRound(teacher, round));
  }

  // ----- Start up -----

  /** Restores a saved student or instructor session after a page reload. */
  async resumeSaved(): Promise<void> {
    const savedStudent = this.readSaved<PlayerCredentials & { name: string }>(STUDENT_KEY);
    const savedTeacher = this.readSaved<TeacherCredentials>(TEACHER_KEY);
    if (!savedStudent && !savedTeacher) return;
    this.booting = true;
    this.notify();
    try {
      if (savedTeacher) {
        this.teacher = savedTeacher;
        await this.refreshTeacher();
        this.startPolling();
        this.setPhase('instructor');
      } else if (savedStudent) {
        this.student = { code: savedStudent.code, playerId: savedStudent.playerId, token: savedStudent.token };
        this.studentName = savedStudent.name;
        await this.refreshStudent();
        this.currentPhase = this.restoredPhase();
        this.startPolling();
      }
    } catch {
      this.forgetSession();
    } finally {
      this.booting = false;
      this.notify();
    }
  }

  // ----- Actions: student session -----

  /** Joins with the access code from the instructor. Throws an ApiError the screen can show. */
  async joinSession(accessCode: string, displayName: string): Promise<void> {
    const code = accessCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) throw new ApiError('SESSION_NOT_FOUND', 'Enter the access code from your instructor.');
    const joined = await this.api.join(code, displayName);
    this.student = { code, playerId: joined.playerId, token: joined.token };
    this.studentName = joined.name;
    this.writeSaved(STUDENT_KEY, { ...this.student, name: joined.name });
    await this.refreshStudent();
    this.currentPhase = this.restoredPhase();
    this.startPolling();
    this.notify();
  }

  // ----- Actions: play -----

  drawCard(): LogEntry {
    const round = this.requireActiveRound();
    const entry = round.drawCard();
    this.afterAction(round);
    return entry;
  }

  /** "Free" redraw (session mode oneFree). In approval mode use requestRedraw instead. */
  discardAndRedraw(): LogEntry {
    const round = this.requireActiveRound();
    const decision = round.redrawDecision;
    if (!decision.allowed || decision.requiresApproval) throw new Error(decision.message);
    const entry = round.discardAndRedraw();
    this.afterAction(round);
    return entry;
  }

  /** Asks the instructor to approve a redraw (session mode approval). */
  async requestRedraw(reason: string, note: string): Promise<void> {
    const round = this.requireActiveRound();
    const entry = round.currentEntry;
    const student = this.student;
    if (!entry || !student) return;
    if (!round.redrawDecision.allowed) throw new ApiError('REDRAW_NOT_ALLOWED', round.redrawDecision.message);
    await this.api.requestRedraw(student, {
      round: round.roundNumber,
      turn: round.currentTurn,
      cardText: entry.cardText,
      reason,
      note,
    });
    await this.refreshStudent();
  }

  /** Keeps the card: withdraws a waiting request, or dismisses a denial. */
  async dismissRedrawRequest(): Promise<void> {
    const request = this.playerView?.redrawRequest;
    if (!request || !this.student) return;
    this.handledRedrawIds.add(request.id);
    await this.api.acknowledgeRedraw(this.student, request.id).catch(() => undefined);
    await this.refreshStudent();
  }

  /** Next turn, or the results screen when the last turn is done. */
  nextTurn(): void {
    const round = this.requireActiveRound();
    round.advance();
    this.saveProgress(round);
    if (round.isComplete) {
      this.setPhase(round.roundNumber === 1 ? 'round1Results' : 'compare');
    } else {
      this.notify();
    }
  }

  // ----- Actions: Round 2 -----

  continueToRoundTwo(): void {
    if (!this.canStartRoundTwo) throw new Error('The instructor has not opened Round 2 yet.');
    this.setPhase('round2Intro');
  }

  beginRoundTwo(): void {
    this.setPhase('round2');
  }

  /** Leaves the session on this device (the instructor can free the seat by removing the name). */
  leaveSession(): void {
    this.forgetSession();
    this.setPhase('join');
  }

  // ----- Actions: instructor -----

  openInstructor(): void {
    if (this.currentPhase !== 'instructor') this.phaseBeforeInstructor = this.currentPhase;
    this.setPhase('instructor');
  }

  /** Leaves the instructor screen without ending the session (the saved key keeps the dashboard reachable). */
  leaveInstructor(): void {
    this.setPhase(this.phaseBeforeInstructor);
  }

  async createSession(input: CreateSessionInput): Promise<void> {
    const created = await this.api.createSession(input);
    await this.signInTeacher({ code: created.code, teacherKey: created.teacherKey });
  }

  /** Opens an existing session with its instructor key (for example from another computer). */
  async openExistingSession(code: string, teacherKey: string): Promise<void> {
    await this.signInTeacher({ code: code.trim().toUpperCase(), teacherKey: teacherKey.trim() });
  }

  signOutTeacher(): void {
    this.forgetSession();
    this.setPhase('join');
  }

  async startRound(round: RoundNumber): Promise<void> {
    await this.requireTeacher((teacher) => this.api.startRound(teacher, round));
  }

  async setJoinLocked(locked: boolean): Promise<void> {
    await this.requireTeacher((teacher) => this.api.setJoinLocked(teacher, locked));
  }

  async closeSession(): Promise<void> {
    await this.requireTeacher((teacher) => this.api.closeSession(teacher));
  }

  async kickPlayer(playerId: string): Promise<void> {
    await this.requireTeacher((teacher) => this.api.kickPlayer(teacher, playerId));
  }

  async decideRedraw(requestId: string, approve: boolean): Promise<void> {
    await this.requireTeacher((teacher) => this.api.decideRedraw(teacher, requestId, approve));
  }

  // ----- AI reflection -----

  reflect(facts: ReflectionFacts): Promise<ReflectionResult> {
    return this.api.reflect(facts);
  }

  aiStatus() {
    return this.api.aiStatus();
  }

  // ----- Polling and syncing -----

  startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => void this.poll(), this.config.pollIntervalMs);
  }

  stopPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /** One round trip to the server; safe to call at any time. */
  async poll(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      if (this.teacher) await this.refreshTeacher();
      else if (this.student) await this.refreshStudent();
      this.setConnectionProblem(false);
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'BAD_TOKEN' || error.code === 'SESSION_NOT_FOUND')) {
        this.leaveSession();
      } else {
        this.setConnectionProblem(true);
      }
    } finally {
      this.refreshing = false;
    }
  }

  // ----- Internals -----

  private async refreshStudent(): Promise<void> {
    if (!this.student) return;
    this.playerView = await this.api.playerView(this.student);
    this.syncRounds();
    this.applyApprovedRedraw();
    this.notify();
  }

  private async refreshTeacher(): Promise<void> {
    if (!this.teacher) return;
    this.latestTeacherView = await this.api.teacherView(this.teacher);
    this.notify();
  }

  /** Creates (or restores) each round once the server says it is open. */
  private syncRounds(): void {
    const view = this.playerView;
    if (!view) return;
    const { status, me } = view;

    for (const roundNumber of [1, 2] as RoundNumber[]) {
      const assignment = me.rounds[roundNumber];
      const open = roundNumber === 1 ? status.state !== 'lobby' : status.state === 'round2' || status.state === 'closed';
      if (!assignment || !open || this.rounds.has(roundNumber)) continue;
      const round = new Round({
        roundNumber,
        startingWealth: assignment.startingWealth,
        totalTurns: status.totalTurns,
        deck: this.deck,
        rng: new SeededRandom(assignment.seed),
        redrawPolicy: createRedrawPolicy(status.redrawMode, status.redrawBudget),
      });
      round.replay(assignment.progress?.actions ?? []);
      this.rounds.set(roundNumber, round);
    }

    if (this.currentPhase === 'lobby' && this.rounds.has(1)) {
      this.currentPhase = this.restoredPhase();
    }
  }

  /** An approved request is applied here, once, and then acknowledged. */
  private applyApprovedRedraw(): void {
    const request = this.playerView?.redrawRequest;
    const round = this.activeRound;
    if (!request || request.status === 'pending' || this.handledRedrawIds.has(request.id) || !this.student) return;
    if (request.status === 'denied') return; // the UI shows the denial until the student dismisses it
    this.handledRedrawIds.add(request.id);
    const stillValid =
      round &&
      round.roundNumber === request.round &&
      round.currentTurn === request.turn &&
      round.phase === 'cardDrawn' &&
      round.redrawDecision.allowed;
    if (stillValid) {
      round.discardAndRedraw();
      this.saveProgress(round);
    }
    void this.api.acknowledgeRedraw(this.student, request.id).catch(() => undefined);
  }

  /** Which screen matches the rounds the student already has (used after joining or reloading). */
  private restoredPhase(): GamePhase {
    const roundOne = this.rounds.get(1);
    const roundTwo = this.rounds.get(2);
    if (!roundOne) return 'lobby';
    if (roundTwo) {
      if (roundTwo.isComplete) return 'compare';
      return roundTwo.actions.length > 0 ? 'round2' : roundOne.isComplete ? 'round2Intro' : 'round1';
    }
    return roundOne.isComplete ? 'round1Results' : 'round1';
  }

  private afterAction(round: Round): void {
    this.saveProgress(round);
    this.notify();
  }

  private saveProgress(round: Round): void {
    if (!this.student) return;
    const entries = round.log.activeEntries();
    const progress: RoundProgress = {
      actions: [...round.actions],
      trajectory: round.trajectory(),
      cards: entries.map((entry) => ({
        turn: entry.turn,
        cardText: entry.cardText,
        category: entry.category,
        lens: entry.lens,
        change: entry.wealthAfter - entry.wealthBefore,
      })),
      redraws: round.log
        .allEntries()
        .filter((entry) => entry.discarded)
        .map((entry) => ({ turn: entry.turn, cardText: entry.cardText, category: entry.category, lens: entry.lens })),
      done: round.isComplete,
    };
    this.api
      .saveProgress(this.student, round.roundNumber, progress)
      .then(() => this.setConnectionProblem(false))
      .catch(() => this.setConnectionProblem(true));
  }

  private async signInTeacher(credentials: TeacherCredentials): Promise<void> {
    this.teacher = credentials;
    try {
      await this.refreshTeacher();
    } catch (error) {
      this.teacher = null;
      throw error;
    }
    this.writeSaved(TEACHER_KEY, credentials);
    this.startPolling();
    this.setPhase('instructor');
  }

  private async requireTeacher<T>(action: (teacher: TeacherCredentials) => Promise<T>): Promise<T> {
    if (!this.teacher) throw new Error('Not signed in as instructor.');
    const result = await action(this.teacher);
    await this.refreshTeacher();
    return result;
  }

  private requireActiveRound(): Round {
    const round = this.activeRound;
    if (!round) throw new Error('No round is being played right now.');
    return round;
  }

  private forgetSession(): void {
    this.stopPolling();
    this.student = null;
    this.teacher = null;
    this.playerView = null;
    this.latestTeacherView = null;
    this.studentName = '';
    this.rounds.clear();
    this.handledRedrawIds.clear();
    this.connectionProblem = false;
    this.storage?.removeItem(STUDENT_KEY);
    this.storage?.removeItem(TEACHER_KEY);
  }

  private setConnectionProblem(value: boolean): void {
    if (this.connectionProblem === value) return;
    this.connectionProblem = value;
    this.notify();
  }

  private readSaved<T>(key: string): T | null {
    try {
      const raw = this.storage?.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private writeSaved(key: string, value: unknown): void {
    try {
      this.storage?.setItem(key, JSON.stringify(value));
    } catch {
      // Private mode or full storage: the game still works, it just cannot restore after a reload.
    }
  }

  private setPhase(phase: GamePhase): void {
    this.currentPhase = phase;
    this.notify();
  }
}
