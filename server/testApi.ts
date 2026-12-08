import { ApiError, type PlayerCredentials, type SessionApi, type TeacherCredentials } from '../src/net/SessionApi';
import type { RoundNumber } from '../src/engine/types';
import { SessionError, type SessionStore } from './sessions';

/** Runs the real server rules in memory, so Game can be tested without a network. */
export function localApi(store: SessionStore): SessionApi {
  const wrap = async <T>(fn: () => T): Promise<T> => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof SessionError) throw new ApiError(error.code, error.message);
      throw error;
    }
  };
  return {
    createSession: (input) => wrap(() => store.createSession(input)),
    publicStatus: (code) => wrap(() => store.publicStatus(code)),
    join: (code, name) => wrap(() => store.join(code, name)),
    playerView: (p: PlayerCredentials) => wrap(() => store.playerView(p.code, p.playerId, p.token)),
    saveProgress: (p, round, progress) => wrap(() => store.saveProgress(p.code, p.playerId, p.token, round, progress)),
    requestRedraw: (p, input) => wrap(() => store.requestRedraw(p.code, p.playerId, p.token, input)),
    revealStart: (p, round) => wrap(() => store.revealStart(p.code, p.playerId, p.token, round)),
    redoRound: (p, round) => wrap(() => store.redoRound(p.code, p.playerId, p.token, round)),
    chooseRoundThree: (p, persona, paths) => wrap(() => store.chooseRoundThree(p.code, p.playerId, p.token, persona, paths)),
    acknowledgeRedraw: (p, id) => wrap(() => store.acknowledgeRedraw(p.code, p.playerId, p.token, id)),
    teacherView: (t: TeacherCredentials) => wrap(() => store.teacherView(t.code, t.teacherKey)),
    startRound: (t, round: RoundNumber) => wrap(() => store.startRound(t.code, t.teacherKey, round)),
    setJoinLocked: (t, locked) => wrap(() => store.setJoinLocked(t.code, t.teacherKey, locked)),
    setSyncTurns: (t, enabled) => wrap(() => store.setSyncTurns(t.code, t.teacherKey, enabled)),
    closeSession: (t) => wrap(() => store.closeSession(t.code, t.teacherKey)),
    kickPlayer: (t, id) => wrap(() => store.kickPlayer(t.code, t.teacherKey, id)),
    decideRedraw: (t, id, approve) => wrap(() => store.decideRedraw(t.code, t.teacherKey, id, approve)),
    reflect: async () => {
      throw new Error('not used');
    },
    aiStatus: async () => ({ available: false, model: 'none' }),
  };
}
