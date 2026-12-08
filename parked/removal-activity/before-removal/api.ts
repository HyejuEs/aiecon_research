/**
 * Data shapes shared by the browser app and the session server.
 * Keeping them in one file means both sides always agree on what is sent over the network.
 */
import type { CategoryId, Lens, RedrawMode, RoundAction, RoundNumber } from '../engine/types';

/** lobby: students wait · round1/round2: that round is open · closed: session is over. */
export type SessionState = 'lobby' | 'round1' | 'round2' | 'closed';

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
  /** Round the optional "remove one card" activity is open for, or null when it is not running. */
  removalRound: RoundNumber | null;
}

/** What the server hands to a player for one round. The seed makes a reload replay the same cards. */
export interface RoundAssignment {
  seed: number;
  startingWealth: number;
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

/**
 * A student's answer in the optional "remove one card" activity: which card they would take out,
 * and what their round would have looked like without it (computed by the student's app).
 */
export interface RemovalChoice {
  round: RoundNumber;
  turn: number;
  cardText: string;
  category: CategoryId;
  lens: Lens;
  /** What the removed card did to wealth. */
  cardChange: number;
  trajectoryBefore: number[];
  trajectoryAfter: number[];
  /** Later cards that disappeared too because they depended on the removed card. */
  droppedTexts: string[];
  note: string;
}

/** One anonymous answer shown to students after they submit their own. */
export interface ClassRemovalEntry {
  self: boolean;
  choice: RemovalChoice;
}

/** One line of the class data a student sees: the display name the classmate typed when joining. */
export interface ClassEntry {
  name: string;
  self: boolean;
  trajectory: number[];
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
  /** Everyone's removal answers for the open activity. Empty until this student has submitted. */
  classRemovals: ClassRemovalEntry[];
}

export interface TeacherPlayer {
  id: string;
  name: string;
  joinedAt: number;
  rounds: Partial<Record<RoundNumber, PlayerRoundView>>;
  removals: Partial<Record<RoundNumber, RemovalChoice>>;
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
  /** Class view: how many of each lens were drawn in total. */
  lensTotals: Record<Lens, number> | null;
}

export interface ReflectionResult {
  questions: string[];
  assignment: { title: string; prompt: string; steps: string[] };
  /** "ai" when the local model wrote it; "template" when the built-in fallback was used. */
  source: 'ai' | 'template';
  model: string | null;
}

export interface AiStatus {
  available: boolean;
  model: string;
}
