import { ApiError, type PlayerCredentials, type SessionApi, type TeacherCredentials } from '../net/SessionApi';
import type {
  CreateSessionInput,
  GroupInfo,
  PlayerView,
  RedrawRequest,
  ReflectionFacts,
  ReflectionResult,
  RoundProgress,
  SessionStatus,
  TeacherView,
} from '../shared/api';
import { GIVE_UP_PATHS } from '../data/givingUp';
import type { Card } from './Card';
import { CardPool } from './CardPool';
import { ClassStatistics } from './ClassStatistics';
import { Deck } from './Deck';
import { cardIdsOfPaths, restrictDeck, type RestrictedDeck } from './DeckRestriction';
import type { PersonaProfile } from './Persona';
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
  | 'round3Intro'
  | 'round3'
  | 'round3Results'
  | 'assignment'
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
const REFLECTION_KEY = 'aiecon.reflection.';

/** Which discussion page: after Round 1, after Round 2 (both rounds), or after Round 3. */
export type AssignmentStage = 'round1' | 'final' | 'round3';

/** One button of the student navigation bar (go back to earlier results or discussions). */
export interface NavItem {
  key: string;
  label: string;
  phase: GamePhase;
  stage?: AssignmentStage;
  active: boolean;
  /** Screens that belong to this button's round (so the button of the round being played can be marked). */
  group: GamePhase[];
  /** This is the round the student is playing right now (shown in red). */
  current: boolean;
}

/** One student's line on the class chart or one row of the ranking table. */
export interface TrajectoryLine {
  label: string;
  /** [start, after T1, ...]; shorter than a full round while the student is still playing. */
  values: number[];
  self: boolean;
  done: boolean;
  /** Group number, when groups exist. */
  group?: number | null;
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
  private phaseBeforeAssignment: GamePhase = 'round1Results';
  private assignmentChoice: AssignmentStage | null = null;
  private readonly reflections = new Map<AssignmentStage, ReflectionResult>();

  private student: PlayerCredentials | null = null;
  private studentName = '';
  private playerView: PlayerView | null = null;

  private teacher: TeacherCredentials | null = null;
  private latestTeacherView: TeacherView | null = null;

  private readonly rounds = new Map<RoundNumber, Round>();
  private readonly deck: Deck;
  private readonly cards: readonly Card[];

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
    this.cards = pool.approvedCards();
    this.deck = new Deck(this.cards);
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
    if (this.currentPhase === 'round3') return this.getRound(3);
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
        group: entry.group,
      };
    });
  }

  /** The student's group (about 4 people who draw together and discuss together), or null. */
  get groupInfo(): GroupInfo | null {
    return this.playerView?.group ?? null;
  }

  /**
   * Group mates the student has to wait for before drawing. Everyone in a group draws turn N only
   * after every member has finished turn N-1, so the group moves through each turn together.
   */
  groupWaitingFor(): string[] {
    const round = this.activeRound;
    const group = this.groupInfo;
    if (!round || !group || !this.playerView?.status.syncTurns || round.phase !== 'awaitingDraw') return [];
    const needed = round.currentTurn - 1;
    // Only people who are here and have started this round can hold the group up: someone who closed
    // the tab, or has not chosen a persona yet, never blocks everybody else.
    return group.members
      .filter((member) => {
        const done = member.turnsDone[round.roundNumber];
        return !member.self && member.online && done !== undefined && done < needed;
      })
      .map((member) => member.name);
  }

  /** Round 2: has this student pressed "Draw starting money" yet? */
  startRevealed(roundNumber: RoundNumber): boolean {
    return this.playerView?.me.rounds[roundNumber]?.revealed === true;
  }

  /** Round 2: draws the starting money, which also shows it to the student's group. */
  async revealStart(roundNumber: RoundNumber): Promise<void> {
    if (!this.student) return;
    await this.api.revealStart(this.student, roundNumber);
    await this.refreshStudent();
  }

  /**
   * The student's group on the chart: everyone in the same group (the student's own line comes from
   * the local round so it is never a poll behind). Without groups it is just the student.
   */
  groupLines(roundNumber: RoundNumber): TrajectoryLine[] {
    const lines = this.classLines(roundNumber);
    const mine = this.rounds.get(roundNumber);
    const own = lines.find((line) => line.self);
    const group = own?.group ?? this.playerView?.group?.number ?? null;
    const inGroup = lines.filter((line) => line.self || (group !== null && line.group === group));
    if (!own && mine) {
      const values = mine.trajectory();
      inGroup.unshift({ label: `${this.studentName} (you)`, values, self: true, done: values.length >= this.totalTurns + 1, group });
    }
    return inGroup;
  }

  /** What the Discard & redraw button should do for the card on screen. */
  get redrawState(): RedrawState | null {
    const round = this.activeRound;
    const status = this.playerView?.status;
    if (!round || !status) return null;
    const latest = this.playerView?.redrawRequest;
    const request = latest && !this.handledRedrawIds.has(latest.id) ? latest : null;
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
        group: player.group,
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

  // ----- Discussion and assignment page -----

  /** The discussion page being shown (or, by default, the latest one that fits the student's progress). */
  get assignmentStage(): AssignmentStage {
    if (this.assignmentChoice) return this.assignmentChoice;
    if (this.rounds.get(3)?.isComplete) return 'round3';
    return this.rounds.get(2)?.isComplete ? 'final' : 'round1';
  }

  openAssignment(stage?: AssignmentStage): void {
    this.assignmentChoice = stage ?? null;
    if (this.currentPhase !== 'assignment') this.phaseBeforeAssignment = this.currentPhase;
    this.setPhase('assignment');
  }

  closeAssignment(): void {
    this.assignmentChoice = null;
    this.setPhase(this.phaseBeforeAssignment);
  }

  /** Personal questions are written once per discussion page and kept until the student asks for new ones. */
  savedReflection(stage: AssignmentStage): ReflectionResult | null {
    const memory = this.reflections.get(stage);
    if (memory) return memory;
    try {
      const raw = this.storage?.getItem(REFLECTION_KEY + stage);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ReflectionResult;
      this.reflections.set(stage, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  saveReflection(stage: AssignmentStage, result: ReflectionResult): void {
    this.reflections.set(stage, result);
    this.writeSaved(REFLECTION_KEY + stage, result);
  }

  // ----- Navigation between finished screens -----

  /**
   * Buttons that let a student move freely between the rounds they can reach: each opened round, and the
   * discussion pages of the finished ones. A round in progress takes them back to where they stopped.
   */
  get navItems(): NavItem[] {
    if (this.teacher || !this.student) return [];
    const done = (round: RoundNumber) => this.rounds.get(round)?.isComplete === true;
    const started = (round: RoundNumber) => (this.rounds.get(round)?.actions.length ?? 0) > 0;
    const items: Omit<NavItem, 'active' | 'current'>[] = [];
    if (this.rounds.has(1)) {
      items.push({ key: 'r1', label: done(1) ? 'Round 1 results' : 'Round 1', phase: done(1) ? 'round1Results' : 'round1', group: ['round1', 'round1Results'] });
      if (done(1)) items.push({ key: 'r1d', label: 'Round 1 discussion', phase: 'assignment', stage: 'round1', group: [] });
    }
    if (this.rounds.has(2)) {
      items.push({
        key: 'r2',
        label: done(2) ? 'Round 1 vs 2' : 'Round 2',
        phase: done(2) ? 'compare' : started(2) ? 'round2' : 'round2Intro',
        group: ['round2Intro', 'round2', 'compare'],
      });
      if (done(2)) items.push({ key: 'r2d', label: 'Round 2 discussion', phase: 'assignment', stage: 'final', group: [] });
    }
    if (this.rounds.has(3) || this.canStartRoundThree) {
      items.push({
        key: 'r3',
        label: done(3) ? 'Round 3 results' : 'Round 3',
        phase: done(3) ? 'round3Results' : this.rounds.has(3) && started(3) ? 'round3' : 'round3Intro',
        group: ['round3Intro', 'round3', 'round3Results'],
      });
      if (done(3)) items.push({ key: 'r3d', label: 'Round 3 discussion', phase: 'assignment', stage: 'round3', group: [] });
    }
    const here = this.restoredPhase();
    return items.map((item) => ({
      ...item,
      active: this.currentPhase === item.phase && (item.stage === undefined || this.assignmentStage === item.stage),
      current: item.group.includes(here),
    }));
  }

  goTo(item: NavItem): void {
    if (item.phase === 'assignment') this.openAssignment(item.stage);
    else {
      this.assignmentChoice = null;
      this.setPhase(item.phase);
    }
  }

  /** The round the student is looking at right now (a round screen or its discussion page), if any. */
  get viewedRound(): RoundNumber | null {
    switch (this.currentPhase) {
      case 'round1':
      case 'round1Results':
        return 1;
      case 'round2Intro':
      case 'round2':
      case 'compare':
        return 2;
      case 'round3Intro':
      case 'round3':
      case 'round3Results':
        return 3;
      case 'assignment':
        return this.assignmentStage === 'round1' ? 1 : this.assignmentStage === 'final' ? 2 : 3;
      default:
        return null;
    }
  }

  /**
   * Plays a round again with new cards. The old line leaves the class chart, the saved discussion
   * questions that used it are dropped, and Round 3 goes back to choosing a persona.
   */
  async redoRound(roundNumber: RoundNumber): Promise<void> {
    if (!this.student) return;
    await this.api.redoRound(this.student, roundNumber);
    this.rounds.delete(roundNumber);
    this.assignmentChoice = null;
    const stale: AssignmentStage[] = roundNumber === 1 ? ['round1', 'final'] : roundNumber === 2 ? ['final'] : ['round3'];
    stale.forEach((stage) => {
      this.reflections.delete(stage);
      this.storage?.removeItem(REFLECTION_KEY + stage);
    });
    await this.refreshStudent();
    this.setPhase(roundNumber === 1 ? 'round1' : roundNumber === 2 ? 'round2' : 'round3Intro');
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
    const waiting = this.groupWaitingFor();
    if (waiting.length > 0) throw new Error(`Your group is not ready yet: ${waiting.join(', ')}.`);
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

  /**
   * The instructor approved the report: the student presses the button, this discards the card and
   * draws a new one, once. Nothing is redrawn behind the student's back.
   */
  useApprovedRedraw(): LogEntry {
    const request = this.playerView?.redrawRequest;
    const round = this.requireActiveRound();
    const student = this.student;
    if (!request || request.status !== 'approved' || !student || this.handledRedrawIds.has(request.id)) {
      throw new Error('There is no approved redraw to use.');
    }
    const stillValid = request.round === round.roundNumber && request.turn === round.currentTurn && round.phase === 'cardDrawn';
    this.handledRedrawIds.add(request.id);
    void this.api.acknowledgeRedraw(student, request.id).catch(() => undefined);
    if (!stillValid) throw new Error('This approval is for a card you are no longer on.');
    const entry = round.discardAndRedraw();
    this.afterAction(round);
    return entry;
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
      this.setPhase(round.roundNumber === 1 ? 'round1Results' : round.roundNumber === 2 ? 'compare' : 'round3Results');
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

  // ----- Actions: Round 3 (persona and giving things up) -----

  /** The instructor opened Round 3 and this student has finished Round 2. */
  get canStartRoundThree(): boolean {
    return this.sessionStatus?.state === 'round3' || this.sessionStatus?.state === 'closed' ? this.rounds.get(2)?.isComplete === true : false;
  }

  continueToRoundThree(): void {
    if (!this.canStartRoundThree) throw new Error('The instructor has not opened Round 3 yet.');
    this.setPhase('round3Intro');
  }

  /** The persona the student already confirmed for Round 3, if any. */
  get roundThreeChoice(): { persona: PersonaProfile; paths: string[] } | null {
    const assignment = this.playerView?.me.rounds[3];
    return assignment?.persona ? { persona: assignment.persona, paths: assignment.paths ?? [] } : null;
  }

  /** What giving up these paths does to the deck of a persona: what leaves, and what leaves with it. */
  previewGiveUps(persona: PersonaProfile, paths: readonly string[]): RestrictedDeck {
    return restrictDeck(this.cards, cardIdsOfPaths(paths), persona.flags);
  }

  /** Locks in the persona and the paths for Round 3 (once). The round is built on the next refresh. */
  async chooseRoundThree(persona: PersonaProfile, paths: string[]): Promise<void> {
    if (!this.student) return;
    await this.api.chooseRoundThree(this.student, persona, paths);
    await this.refreshStudent();
  }

  beginRoundThree(): void {
    if (!this.rounds.has(3)) throw new Error('Choose your persona first.');
    this.setPhase('round3');
  }

  /** Names of the paths a student gave up, in words (for the results and the questions). */
  pathTitles(paths: readonly string[]): string[] {
    return paths.map((id) => GIVE_UP_PATHS.find((path) => path.id === id)?.title ?? id);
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

  async setSyncTurns(enabled: boolean): Promise<void> {
    await this.requireTeacher((teacher) => this.api.setSyncTurns(teacher, enabled));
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

    for (const roundNumber of [1, 2, 3] as RoundNumber[]) {
      const assignment = me.rounds[roundNumber];
      const open =
        roundNumber === 1
          ? status.state !== 'lobby'
          : roundNumber === 2
            ? status.state === 'round2' || status.state === 'round3' || status.state === 'closed'
            : status.state === 'round3' || status.state === 'closed';
      if (!assignment || !open || this.rounds.has(roundNumber)) continue;
      if (roundNumber === 3 && !assignment.persona) continue;
      // Round 3: the persona's life status is the starting point, and the paths the student gave up
      // (plus every card that depended on them) are out of the deck.
      const persona = assignment.persona;
      const deck = persona ? new Deck(this.previewGiveUps(persona, assignment.paths ?? []).cards) : this.deck;
      const round = new Round({
        roundNumber,
        startingWealth: assignment.startingWealth,
        totalTurns: status.totalTurns,
        deck,
        rng: new SeededRandom(assignment.seed),
        redrawPolicy: createRedrawPolicy(status.redrawMode, status.redrawBudget),
        initialFlags: persona?.flags,
      });
      round.replay(assignment.progress?.actions ?? []);
      this.rounds.set(roundNumber, round);
    }

    if (this.currentPhase === 'lobby' && this.rounds.has(1)) {
      this.currentPhase = this.restoredPhase();
    }
  }

  /** Which screen matches the rounds the student already has (used after joining or reloading). */
  private restoredPhase(): GamePhase {
    const roundOne = this.rounds.get(1);
    const roundTwo = this.rounds.get(2);
    const roundThree = this.rounds.get(3);
    if (!roundOne) return 'lobby';
    if (roundThree) {
      if (roundThree.isComplete) return 'round3Results';
      return roundThree.actions.length > 0 ? 'round3' : 'round3Intro';
    }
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
    (['round1', 'final', 'round3'] as AssignmentStage[]).forEach((stage) => this.storage?.removeItem(REFLECTION_KEY + stage));
    this.reflections.clear();
    this.assignmentChoice = null;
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
