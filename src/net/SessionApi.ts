import type {
  AiStatus,
  ApiErrorCode,
  CreatedSession,
  CreateSessionInput,
  JoinedPlayer,
  PlayerView,
  RedrawRequest,
  ReflectionFacts,
  ReflectionResult,
  RoundProgress,
  SessionStatus,
  TeacherView,
} from '../shared/api';
import type { PersonaProfile } from '../engine/Persona';
import type { RoundNumber } from '../engine/types';

/** Error with a machine-readable code, so screens can show a friendly message. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'NETWORK',
    message: string,
  ) {
    super(message);
  }
}

export interface PlayerCredentials {
  code: string;
  playerId: string;
  token: string;
}

export interface TeacherCredentials {
  code: string;
  teacherKey: string;
}

/**
 * Everything the app asks of the session server.
 * The browser uses HttpSessionApi; tests plug in an in-memory version, so the game logic never
 * depends on the network.
 */
export interface SessionApi {
  createSession(input: CreateSessionInput): Promise<CreatedSession>;
  publicStatus(code: string): Promise<SessionStatus>;
  join(code: string, name: string): Promise<JoinedPlayer>;
  playerView(player: PlayerCredentials): Promise<PlayerView>;
  saveProgress(player: PlayerCredentials, round: RoundNumber, progress: RoundProgress): Promise<void>;
  requestRedraw(
    player: PlayerCredentials,
    input: { round: RoundNumber; turn: number; cardText: string; reason: string; note: string },
  ): Promise<RedrawRequest>;
  acknowledgeRedraw(player: PlayerCredentials, requestId: string): Promise<void>;
  revealStart(player: PlayerCredentials, round: RoundNumber): Promise<void>;
  redoRound(player: PlayerCredentials, round: RoundNumber): Promise<void>;
  chooseRoundThree(player: PlayerCredentials, persona: PersonaProfile, paths: string[]): Promise<void>;

  teacherView(teacher: TeacherCredentials): Promise<TeacherView>;
  startRound(teacher: TeacherCredentials, round: RoundNumber): Promise<SessionStatus>;
  setJoinLocked(teacher: TeacherCredentials, locked: boolean): Promise<SessionStatus>;
  closeSession(teacher: TeacherCredentials): Promise<SessionStatus>;
  setSyncTurns(teacher: TeacherCredentials, enabled: boolean): Promise<SessionStatus>;
  kickPlayer(teacher: TeacherCredentials, playerId: string): Promise<void>;
  decideRedraw(teacher: TeacherCredentials, requestId: string, approve: boolean): Promise<RedrawRequest>;

  reflect(facts: ReflectionFacts): Promise<ReflectionResult>;
  aiStatus(): Promise<AiStatus>;
}

/** Talks to server/index.ts over fetch. */
export class HttpSessionApi implements SessionApi {
  constructor(private readonly baseUrl = '') {}

  private async request<T>(
    method: string,
    path: string,
    options: { body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...options.headers },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError('NETWORK', 'Cannot reach the class server. Check your connection.');
    }
    const data = (await response.json().catch(() => ({}))) as { error?: { code: ApiErrorCode; message: string } };
    if (!response.ok) {
      throw new ApiError(data.error?.code ?? 'BAD_REQUEST', data.error?.message ?? 'Something went wrong.');
    }
    return data as T;
  }

  private playerPath(player: PlayerCredentials): string {
    return `/sessions/${encodeURIComponent(player.code)}/players/${player.playerId}`;
  }

  private playerHeaders(player: PlayerCredentials): Record<string, string> {
    return { 'x-player-token': player.token };
  }

  private teacherPath(teacher: TeacherCredentials): string {
    return `/sessions/${encodeURIComponent(teacher.code)}/teacher`;
  }

  private teacherHeaders(teacher: TeacherCredentials): Record<string, string> {
    return { 'x-teacher-key': teacher.teacherKey };
  }

  createSession(input: CreateSessionInput) {
    return this.request<CreatedSession>('POST', '/sessions', { body: input });
  }

  publicStatus(code: string) {
    return this.request<SessionStatus>('GET', `/sessions/${encodeURIComponent(code)}/public`);
  }

  join(code: string, name: string) {
    return this.request<JoinedPlayer>('POST', `/sessions/${encodeURIComponent(code)}/join`, { body: { name } });
  }

  playerView(player: PlayerCredentials) {
    return this.request<PlayerView>('GET', this.playerPath(player), { headers: this.playerHeaders(player) });
  }

  async saveProgress(player: PlayerCredentials, round: RoundNumber, progress: RoundProgress) {
    await this.request('PUT', `${this.playerPath(player)}/progress`, {
      body: { round, progress },
      headers: this.playerHeaders(player),
    });
  }

  requestRedraw(
    player: PlayerCredentials,
    input: { round: RoundNumber; turn: number; cardText: string; reason: string; note: string },
  ) {
    return this.request<RedrawRequest>('POST', `${this.playerPath(player)}/redraw-requests`, {
      body: input,
      headers: this.playerHeaders(player),
    });
  }

  async acknowledgeRedraw(player: PlayerCredentials, requestId: string) {
    await this.request('POST', `${this.playerPath(player)}/redraw-requests/${requestId}/ack`, {
      body: {},
      headers: this.playerHeaders(player),
    });
  }

  async revealStart(player: PlayerCredentials, round: RoundNumber) {
    await this.request('POST', `${this.playerPath(player)}/reveal`, {
      body: { round },
      headers: this.playerHeaders(player),
    });
  }

  async redoRound(player: PlayerCredentials, round: RoundNumber) {
    await this.request('POST', `${this.playerPath(player)}/redo`, {
      body: { round },
      headers: this.playerHeaders(player),
    });
  }

  async chooseRoundThree(player: PlayerCredentials, persona: PersonaProfile, paths: string[]) {
    await this.request('PUT', `${this.playerPath(player)}/persona`, {
      body: { persona, paths },
      headers: this.playerHeaders(player),
    });
  }

  teacherView(teacher: TeacherCredentials) {
    return this.request<TeacherView>('GET', this.teacherPath(teacher), { headers: this.teacherHeaders(teacher) });
  }

  startRound(teacher: TeacherCredentials, round: RoundNumber) {
    return this.request<SessionStatus>('POST', `${this.teacherPath(teacher)}/start-round`, {
      body: { round },
      headers: this.teacherHeaders(teacher),
    });
  }

  setJoinLocked(teacher: TeacherCredentials, locked: boolean) {
    return this.request<SessionStatus>('POST', `${this.teacherPath(teacher)}/lock`, {
      body: { locked },
      headers: this.teacherHeaders(teacher),
    });
  }

  closeSession(teacher: TeacherCredentials) {
    return this.request<SessionStatus>('POST', `${this.teacherPath(teacher)}/close`, {
      body: {},
      headers: this.teacherHeaders(teacher),
    });
  }

  setSyncTurns(teacher: TeacherCredentials, enabled: boolean) {
    return this.request<SessionStatus>('POST', `${this.teacherPath(teacher)}/sync`, {
      body: { enabled },
      headers: this.teacherHeaders(teacher),
    });
  }

  async kickPlayer(teacher: TeacherCredentials, playerId: string) {
    await this.request('DELETE', `${this.teacherPath(teacher)}/players/${playerId}`, {
      headers: this.teacherHeaders(teacher),
    });
  }

  decideRedraw(teacher: TeacherCredentials, requestId: string, approve: boolean) {
    return this.request<RedrawRequest>('POST', `${this.teacherPath(teacher)}/redraw-requests/${requestId}`, {
      body: { approve },
      headers: this.teacherHeaders(teacher),
    });
  }

  reflect(facts: ReflectionFacts) {
    return this.request<ReflectionResult>('POST', '/reflection', { body: { facts } });
  }

  aiStatus() {
    return this.request<AiStatus>('GET', '/ai/status');
  }

}
