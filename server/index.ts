import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { checkAiStatus, DEFAULT_REFLECTION_OPTIONS, generateReflection, warmUpModel } from './reflection';
import { SessionError, SessionStore } from './sessions';
import type { CreateSessionInput, ReflectionFacts } from '../src/shared/api';
import type { RoundNumber } from '../src/engine/types';

/**
 * Small HTTP server for a classroom: sessions, join keys, progress and the AI reflection call.
 * No framework: Node's own `http` is enough for these few routes.
 *   npm run server   -> API on http://localhost:8787 (the Vite dev server proxies /api to it)
 *   npm start        -> builds the app and serves it together with the API on one port
 */
const PORT = Number(process.env.PORT ?? 8787);
const store = new SessionStore({ persistPath: resolve(process.env.SESSIONS_FILE ?? 'server/data/sessions.json') });
const distDir = resolve('dist');

// ----- Helpers -----

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > 200_000) throw new SessionError('BAD_REQUEST', 'Request too large.', 413);
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new SessionError('BAD_REQUEST', 'Body is not valid JSON.');
  }
}

const header = (request: IncomingMessage, name: string): string => String(request.headers[name] ?? '');

/** Slows down people who guess access codes or instructor keys. */
const failures = new Map<string, { count: number; resetAt: number }>();
function guardGuessing(request: IncomingMessage, failed: boolean): void {
  const ip = request.socket.remoteAddress ?? 'unknown';
  const now = Date.now();
  const entry = failures.get(ip);
  if (entry && entry.resetAt > now && entry.count >= 40) {
    throw new SessionError('RATE_LIMITED', 'Too many wrong attempts. Wait a minute and try again.', 429);
  }
  if (!failed) return;
  if (!entry || entry.resetAt <= now) failures.set(ip, { count: 1, resetAt: now + 60_000 });
  else entry.count += 1;
}

/** The local model is CPU-bound, so answer one reflection request at a time. */
let reflectionQueue: Promise<unknown> = Promise.resolve();
function queueModelCall<T>(job: () => Promise<T>): Promise<T> {
  const run = reflectionQueue.then(job);
  reflectionQueue = run.catch(() => undefined);
  return run;
}

// ----- Routing -----

async function handleApi(request: IncomingMessage, response: ServerResponse, path: string[]): Promise<void> {
  const method = request.method ?? 'GET';
  const body = method === 'GET' || method === 'DELETE' ? {} : await readJson(request);
  const teacherKey = header(request, 'x-teacher-key');
  const token = header(request, 'x-player-token');

  try {
    // /api/health, /api/ai/status, /api/reflection
    if (path[0] === 'health') return sendJson(response, 200, { ok: true });
    if (path[0] === 'ai' && path[1] === 'status') return sendJson(response, 200, await checkAiStatus());
    if (path[0] === 'reflection' && method === 'POST') {
      const facts = body.facts as ReflectionFacts | undefined;
      if (!facts || !Array.isArray(facts.rounds) || facts.rounds.length === 0) {
        throw new SessionError('BAD_REQUEST', 'Missing reflection facts.');
      }
      return sendJson(response, 200, await queueModelCall(() => generateReflection(facts)));
    }
    if (path[0] !== 'sessions') throw new SessionError('NOT_FOUND', 'Unknown route.', 404);

    // POST /api/sessions
    if (path.length === 1 && method === 'POST') {
      return sendJson(response, 201, store.createSession(body as unknown as CreateSessionInput));
    }

    const code = path[1] ?? '';
    const section = path[2];

    // GET /api/sessions/:code/public
    if (section === 'public' && method === 'GET') {
      try {
        return sendJson(response, 200, store.publicStatus(code));
      } catch (error) {
        guardGuessing(request, true);
        throw error;
      }
    }

    // POST /api/sessions/:code/join
    if (section === 'join' && method === 'POST') {
      guardGuessing(request, false);
      try {
        return sendJson(response, 201, store.join(code, String(body.name ?? '')));
      } catch (error) {
        if (error instanceof SessionError && error.code === 'SESSION_NOT_FOUND') guardGuessing(request, true);
        throw error;
      }
    }

    // /api/sessions/:code/players/:id[/progress|/redraw-requests[/:rid/ack]]
    if (section === 'players') {
      const playerId = path[3] ?? '';
      const part = path[4];
      if (!part && method === 'GET') return sendJson(response, 200, store.playerView(code, playerId, token));
      if (part === 'progress' && method === 'PUT') {
        const round = Number(body.round) as RoundNumber;
        if (round !== 1 && round !== 2 && round !== 3) throw new SessionError('BAD_REQUEST', 'Round must be 1, 2 or 3.');
        store.saveProgress(code, playerId, token, round, body.progress as never);
        return sendJson(response, 200, { ok: true });
      }
      if (part === 'reveal' && method === 'POST') {
        const round = Number(body.round) as RoundNumber;
        if (round !== 1 && round !== 2) throw new SessionError('BAD_REQUEST', 'Round must be 1 or 2.');
        store.revealStart(code, playerId, token, round);
        return sendJson(response, 200, { ok: true });
      }
      if (part === 'redo' && method === 'POST') {
        const round = Number(body.round) as RoundNumber;
        if (round !== 1 && round !== 2 && round !== 3) throw new SessionError('BAD_REQUEST', 'Round must be 1, 2 or 3.');
        store.redoRound(code, playerId, token, round);
        return sendJson(response, 200, { ok: true });
      }
      if (part === 'persona' && method === 'PUT') {
        store.chooseRoundThree(code, playerId, token, body.persona as never, body.paths as never);
        return sendJson(response, 200, { ok: true });
      }
      if (part === 'redraw-requests' && method === 'POST' && !path[5]) {
        const input = body as { round: RoundNumber; turn: number; cardText: string; reason: string; note: string };
        return sendJson(response, 201, store.requestRedraw(code, playerId, token, input));
      }
      if (part === 'redraw-requests' && path[6] === 'ack' && method === 'POST') {
        store.acknowledgeRedraw(code, playerId, token, path[5]);
        return sendJson(response, 200, { ok: true });
      }
    }

    // /api/sessions/:code/teacher/...
    if (section === 'teacher') {
      guardGuessing(request, false);
      try {
        const part = path[3];
        if (!part && method === 'GET') return sendJson(response, 200, store.teacherView(code, teacherKey));
        if (part === 'start-round' && method === 'POST') {
          return sendJson(response, 200, store.startRound(code, teacherKey, Number(body.round) as RoundNumber));
        }
        if (part === 'lock' && method === 'POST') {
          return sendJson(response, 200, store.setJoinLocked(code, teacherKey, Boolean(body.locked)));
        }
        if (part === 'sync' && method === 'POST') {
          return sendJson(response, 200, store.setSyncTurns(code, teacherKey, Boolean(body.enabled)));
        }
        if (part === 'close' && method === 'POST') return sendJson(response, 200, store.closeSession(code, teacherKey));
        if (part === 'players' && path[4] && method === 'DELETE') {
          store.kickPlayer(code, teacherKey, path[4]);
          return sendJson(response, 200, { ok: true });
        }
        if (part === 'redraw-requests' && path[4] && method === 'POST') {
          return sendJson(response, 200, store.decideRedraw(code, teacherKey, path[4], Boolean(body.approve)));
        }
      } catch (error) {
        if (error instanceof SessionError && error.code === 'BAD_TEACHER_KEY') guardGuessing(request, true);
        throw error;
      }
    }

    throw new SessionError('NOT_FOUND', 'Unknown route.', 404);
  } catch (error) {
    if (error instanceof SessionError) {
      return sendJson(response, error.httpStatus, { error: { code: error.code, message: error.message } });
    }
    console.error(error);
    return sendJson(response, 500, { error: { code: 'BAD_REQUEST', message: 'Unexpected server error.' } });
  }
}

// ----- Static files (after `npm run build`) -----

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(requestPath: string, response: ServerResponse): void {
  const safe = normalize(decodeURIComponent(requestPath)).replace(/^(\.\.[/\\])+/, '');
  let file = join(distDir, safe);
  if (!file.startsWith(distDir) || !existsSync(file) || statSync(file).isDirectory()) file = join(distDir, 'index.html');
  response.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] === 'api') {
    void handleApi(request, response, segments.slice(1).map(decodeURIComponent));
  } else if (existsSync(distDir)) {
    serveStatic(url.pathname, response);
  } else {
    response.writeHead(404, { 'Content-Type': 'text/plain' });
    response.end('Run "npm run build" first, or use "npm run dev" and open the Vite address.');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Session server on http://localhost:${PORT}`);
  const ai = DEFAULT_REFLECTION_OPTIONS;
  console.log(`AI model: ${ai.model} via ${ai.apiUrl ?? ai.host} (optional; templates are used when it is not reachable)`);
});

void warmUpModel(); // load the model in the background so the first reflection is not the slow one

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    store.flush();
    process.exit(0);
  });
}
