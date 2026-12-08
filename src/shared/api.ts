/**
 * Data shapes shared by the browser app and the session server.
 * Keeping them in one file means both sides always agree on what is sent over the network.
 */
import type { PersonaProfile } from '../engine/Persona';
import type { CategoryId, Lens, RedrawMode, RoundAction, RoundNumber } from '../engine/types';

/** lobby: students wait · round1/round2/round3: that round is open · closed: session is over. */
export type SessionState = 'lobby' | 'round1' | 'round2' | 'round3' | 'closed';

/** Settings and counters of one class session (safe to show to students). */
export interface SessionStatus {
  code: string;
  state: SessionState;
  maxStudents: number;
  joinedCount: number;
  joinLocked: boolean;
  redrawMode: RedrawMode;
  /** Redraws allowed per player per round (when redrawMode is not "off"). */
  redrawBudget: number;
  totalTurns: number;
  /** Students per group (0 = the whole class is one group). */
  groupSize: number;
  /** Group members wait for each other before drawing the next card. */
  syncTurns: boolean;
}

/** What the server hands to a player for one round. The seed makes a reload replay the same cards. */
export interface RoundAssignment {
  seed: number;
  startingWealth: number;
  /** Round 2: the student has pressed "Draw starting money", so the group may see the amount. */
  revealed?: boolean;
  /** Round 3: who the student is, and which paths they gave up before the round. */
  persona?: PersonaProfile;
  paths?: string[];
}

export interface CardSummary {
  turn: number;
  cardText: string;
  category: CategoryId;
  lens: Lens;
  change: number;
}

export interface RedrawRecord {
  turn: number;
  cardText: string;
  category: CategoryId;
  lens: Lens;
}

/** A player's saved progress in one round. `actions` is enough to rebuild the round exactly. */
export interface RoundProgress {
  actions: RoundAction[];
  trajectory: number[];
  cards: CardSummary[];
  redraws: RedrawRecord[];
  done: boolean;
}

export type RedrawRequestStatus = 'pending' | 'approved' | 'denied';

export interface RedrawRequest {
  id: string;
  playerId: string;
  playerName: string;
  round: RoundNumber;
  turn: number;
  cardText: string;
  reason: string;
  note: string;
  status: RedrawRequestStatus;
  createdAt: number;
  /** True once the student's app has applied an approved redraw. */
  consumed: boolean;
}

/** One line of the class data a student sees: the display name the classmate typed when joining. */
export interface ClassEntry {
  name: string;
  self: boolean;
  /** Group number, or null before groups are made. */
  group: number | null;
  trajectory: number[];
}

/** One member of the student's own group, as that student may see them. */
export interface GroupMember {
  name: string;
  self: boolean;
  /** Seen by the server in the last 20 seconds. The group never waits for someone who has left. */
  online: boolean;
  /** Turns finished per round (the group waits for the slowest member). */
  turnsDone: Partial<Record<RoundNumber, number>>;
  /** Round 2 starting money, only once that member has drawn it. */
  revealedStart: Partial<Record<RoundNumber, number>>;
}

export interface GroupInfo {
  number: number;
  members: GroupMember[];
}

export interface PlayerRoundView extends RoundAssignment {
  progress: RoundProgress | null;
}

/** Everything a student's app needs on each poll (this also restores a session after a reload). */
export interface PlayerView {
  status: SessionStatus;
  me: { id: string; name: string; rounds: Partial<Record<RoundNumber, PlayerRoundView>> };
  redrawRequest: RedrawRequest | null;
  classTrajectories: Record<RoundNumber, ClassEntry[]>;
  /** The student's group (null before Round 1 opens). */
  group: GroupInfo | null;
}

export interface TeacherPlayer {
  id: string;
  name: string;
  joinedAt: number;
  rounds: Partial<Record<RoundNumber, PlayerRoundView>>;
  group: number | null;
}

export interface TeacherView {
  status: SessionStatus;
  players: TeacherPlayer[];
  redrawRequests: RedrawRequest[];
}

export interface CreateSessionInput {
  maxStudents: number;
  redrawMode: RedrawMode;
  totalTurns?: number;
  /** Students per group, 2 to 12, or 0 for one group (default 4). */
  groupSize?: number;
  /** Group members wait for each other each turn (default true). */
  syncTurns?: boolean;
  /** Optional join code chosen by the instructor (otherwise a random one is generated). */
  customCode?: string;
}

export interface CreatedSession {
  code: string;
  teacherKey: string;
}

export interface JoinedPlayer {
  playerId: string;
  token: string;
  name: string;
}

export type ApiErrorCode =
  | 'SESSION_NOT_FOUND'
  | 'BAD_TEACHER_KEY'
  | 'BAD_TOKEN'
  | 'JOIN_LOCKED'
  | 'JOIN_CLOSED'
  | 'SESSION_FULL'
  | 'NAME_TAKEN'
  | 'NAME_INVALID'
  | 'CODE_TAKEN'
  | 'BAD_REQUEST'
  | 'ROUND_NOT_OPEN'
  | 'REDRAW_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'NOT_FOUND';

// ----- AI reflection -----

export type ReflectionKind = 'student' | 'class';
export type ReflectionLanguage = 'en' | 'ko';

/**
 * Numbers and facts computed by the app (never by the AI). The model only turns them into words.
 * Round 2 fields are present once the student has finished the second round.
 */
export interface ReflectionFacts {
  kind: ReflectionKind;
  language: ReflectionLanguage;
  totalTurns: number;
  rounds: ReflectionRoundFacts[];
}

export interface ReflectionRoundFacts {
  round: RoundNumber;
  startingWealth: number | null;
  finalWealth: number | null;
  classMedianFinal: number;
  classGap: number;
  finishedCount: number;
  /** Share of the class (0 to 100) with lower final wealth. Student view only. */
  percentile: number | null;
  /** Student view: the student's own cards. Class view: empty. */
  cards: CardSummary[];
  redraws: RedrawRecord[];
  /** Round 3: the persona's name and what the student gave up, in words. */
  persona?: string;
  gaveUp?: string[];
  /** Class view: how many of each lens were drawn in total. */
  lensTotals: Record<Lens, number> | null;
}

export interface ReflectionResult {
  questions: string[];
  assignment: { title: string; prompt: string; steps: string[] };
  /**
   * "ai": the model wrote every question. "mixed": some questions came from the template because the
   * model's version did not mention the student's own card or numbers (see `templateSlots`).
   * "template": the built-in fallback wrote everything.
   */
  source: 'ai' | 'mixed' | 'template';
  /** Positions (0-based) of questions that came from the template instead of the model. */
  templateSlots?: number[];
  model: string | null;
}

export interface AiStatus {
  available: boolean;
  model: string;
}
