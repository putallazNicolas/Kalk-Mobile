/**
 * Test-only in-memory server speaking the V2 protocol (docs/V2-PLAN.md §3-§6): refresh-token
 * rotation, push (idempotent, last write wins by HLC string), pull by serverSeq, and the
 * bootstrap of an empty phone (newest workouts complete, older ones as digests; digests computed
 * with `digestFromSyncRows`, like the Worker) plus GET /sync/workouts/<id>. Not exported from the
 * package.
 */
import {
  ACCESS_TOKEN_TTL_MS,
  BOOTSTRAP_FULL_WORKOUTS,
  OWNER_WRITABLE_FIELDS,
  REFRESH_TOKEN_TTL_MS,
  type AuthSession,
  type SyncBootstrapResponse,
  type SyncChange,
  type SyncPulledChange,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncPullResponse,
  type SyncWorkoutResponse,
  type WorkoutDigest,
} from '../contracts';
import { digestFromSyncRows } from '../sync/digest';
import type { FetchLike, SyncClock } from '../sync/engine';

interface StoredRow extends SyncChange {
  serverSeq: number;
}

interface User {
  id: string;
  email: string;
  seq: number;
  rows: Map<string, StoredRow>;
}

export interface FakeRequest {
  method: string;
  path: string;
  /** 1-based count of requests received (all paths). */
  n: number;
  body?: unknown;
}

/** `cut-before`: the request never reaches the server. `cut-after`: it is processed, the answer is lost. */
export type FakeCut = 'cut-before' | 'cut-after' | undefined;

const queryOf = (path: string): Map<string, string> =>
  new Map(
    (path.split('?')[1] ?? '')
      .split('&')
      .filter((pair) => pair !== '')
      .map((pair) => pair.split('=') as [string, string]),
  );

/** An opaque, URL-safe cursor (the real one is base64url). */
const hex = (text: string): string =>
  [...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
const unhex = (cursor: string): string =>
  (cursor.match(/.{4}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join('');

const isLive = (row: SyncChange): boolean =>
  row.payload !== null && typeof row.payload.deletedAt !== 'string';

const startedAtOf = (row: SyncChange): string => String(row.payload?.startedAt ?? '');

export class FakeSyncServer {
  readonly users = new Map<string, User>();
  readonly requests: FakeRequest[] = [];
  /** Decides, per request, whether the network drops it. */
  cut: (request: FakeRequest) => FakeCut = () => undefined;
  private readonly access = new Map<string, { userId: string; expiresAt: number }>();
  private readonly refresh = new Map<string, { userId: string; expiresAt: number }>();
  private counter = 0;

  constructor(private readonly clock: Pick<SyncClock, 'nowMs'>) {}

  rowsOf(userId: string): StoredRow[] {
    return [...(this.users.get(userId)?.rows.values() ?? [])];
  }

  /** V3: a row written by someone else (a coach) straight into the account, as the server would. */
  injectRow(userId: string, change: SyncChange): StoredRow {
    const user = this.users.get(userId) as User;
    user.seq += 1;
    const row: StoredRow = { ...change, serverSeq: user.seq };
    user.rows.set(`${change.entity}|${change.id}`, row);
    return row;
  }

  /** What /auth/verify would answer for this email. */
  createSession(email: string): AuthSession {
    let user = [...this.users.values()].find((u) => u.email === email);
    if (!user) {
      user = { id: `user-${this.users.size + 1}`, email, seq: 0, rows: new Map() };
      this.users.set(user.id, user);
    }
    return this.issue(user.id, email);
  }

  /** Makes every access token invalid right now (the refresh tokens keep working). */
  expireAccessTokens(): void {
    this.access.clear();
  }

  /** Makes every refresh token invalid (180 days without connecting). */
  revokeRefreshTokens(): void {
    this.refresh.clear();
  }

  private issue(userId: string, email: string): AuthSession {
    this.counter += 1;
    const now = this.clock.nowMs();
    const accessToken = `access-${this.counter}`;
    const refreshToken = `refresh-${this.counter}`;
    this.access.set(accessToken, { userId, expiresAt: now + ACCESS_TOKEN_TTL_MS });
    this.refresh.set(refreshToken, { userId, expiresAt: now + REFRESH_TOKEN_TTL_MS });
    return {
      accessToken,
      refreshToken,
      accessExpiresAt: new Date(now + ACCESS_TOKEN_TTL_MS).toISOString(),
      refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_MS).toISOString(),
      user: { id: userId, email },
    };
  }

  readonly fetch: FetchLike = async (url, init) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const request: FakeRequest = {
      method: init.method,
      path,
      n: this.requests.length + 1,
      ...(init.body === undefined ? {} : { body: JSON.parse(init.body) as unknown }),
    };
    this.requests.push(request);
    const cut = this.cut(request);
    if (cut === 'cut-before') throw new Error('network down');
    const answer = this.handle(request, init.headers.authorization);
    if (cut === 'cut-after') throw new Error('connection lost');
    return { status: answer.status, json: async () => answer.body };
  };

  private handle(request: FakeRequest, authorization: string | undefined) {
    const reply = (status: number, body: unknown) => ({ status, body });
    if (request.path === '/health') return reply(200, { ok: true, environment: 'fake' });
    if (request.path === '/auth/refresh') {
      const token = (request.body as { refreshToken?: string } | undefined)?.refreshToken ?? '';
      const found = this.refresh.get(token);
      if (!found || found.expiresAt < this.clock.nowMs()) {
        return reply(400, { error: 'invalid_refresh' });
      }
      this.refresh.delete(token); // rotation: the old one is dead
      const user = this.users.get(found.userId) as User;
      return reply(200, this.issue(user.id, user.email));
    }
    const token = authorization?.replace(/^Bearer /, '') ?? '';
    const session = this.access.get(token);
    if (!session || session.expiresAt < this.clock.nowMs()) {
      return reply(401, { error: 'unauthorized' });
    }
    const user = this.users.get(session.userId) as User;
    if (request.path === '/sync/push') return reply(200, this.push(user, request.body));
    if (request.path.startsWith('/sync/pull')) {
      const query = queryOf(request.path);
      return reply(200, this.pull(user, Number(query.get('since')), Number(query.get('limit'))));
    }
    if (request.path.startsWith('/sync/bootstrap')) {
      return reply(200, this.bootstrap(user, queryOf(request.path)));
    }
    const workout = /^\/sync\/workouts\/([^/?]+)/.exec(request.path);
    if (workout) {
      const found = this.workout(user, decodeURIComponent(workout[1] as string));
      return found ? reply(200, found) : reply(404, { error: 'not_found' });
    }
    return reply(404, { error: 'not_found' });
  }

  /** The workout's live rows, "workout" row included; null when it is missing or deleted. */
  private workout(user: User, workoutId: string): SyncWorkoutResponse | null {
    const rows = [...user.rows.values()]
      .filter((r) => r.workoutId === workoutId && isLive(r))
      .sort((a, b) => a.serverSeq - b.serverSeq);
    if (!rows.some((r) => r.entity === 'workout')) return null;
    return {
      changes: rows as SyncPulledChange[],
      serverTime: new Date(this.clock.nowMs()).toISOString(),
    };
  }

  private bootstrap(user: User, query: Map<string, string>): SyncBootstrapResponse {
    const limit = Number(query.get('limit'));
    const raw = query.get('cursor');
    let cursor: { since: number; after: number; full: string[] };
    if (raw === undefined || raw === '') {
      const since = user.seq;
      const workouts = [...user.rows.values()]
        .filter((r) => r.entity === 'workout' && isLive(r) && r.serverSeq <= since)
        .sort((a, b) => startedAtOf(b).localeCompare(startedAtOf(a)) || (a.id < b.id ? 1 : -1));
      const unfinished = workouts.filter((r) => r.payload?.finishedAt === undefined);
      const full = [
        ...new Set([...workouts.slice(0, BOOTSTRAP_FULL_WORKOUTS), ...unfinished].map((r) => r.id)),
      ];
      cursor = { since, after: 0, full };
    } else {
      cursor = JSON.parse(unhex(raw)) as typeof cursor;
    }
    const fullSet = new Set(cursor.full);
    const eligible = [...user.rows.values()]
      .filter(
        (r) =>
          isLive(r) &&
          r.serverSeq <= cursor.since &&
          r.serverSeq > cursor.after &&
          (r.workoutId === undefined || r.entity === 'workout' || fullSet.has(r.workoutId)),
      )
      .sort((a, b) => a.serverSeq - b.serverSeq);
    const page = eligible.slice(0, limit);
    const older = page.filter((r) => r.entity === 'workout' && !fullSet.has(r.id));
    const exercises = [...user.rows.values()].filter((r) => r.entity === 'exercise');
    const digests: WorkoutDigest[] = [];
    for (const row of older) {
      const mine = [...user.rows.values()].filter((r) => r.workoutId === row.id);
      const digest = digestFromSyncRows([...mine, ...exercises]);
      if (digest) digests.push(digest);
    }
    const last = page[page.length - 1];
    const hasMore = eligible.length > page.length;
    return {
      changes: page as SyncPulledChange[],
      digests,
      ...(hasMore && last
        ? { cursor: hex(JSON.stringify({ ...cursor, after: last.serverSeq })) }
        : {}),
      hasMore,
      since: cursor.since,
      totalWorkouts: [...user.rows.values()].filter(
        (r) => r.entity === 'workout' && isLive(r) && r.serverSeq <= cursor.since,
      ).length,
      serverTime: new Date(this.clock.nowMs()).toISOString(),
    };
  }

  private push(user: User, raw: unknown): SyncPushResponse {
    const { changes } = raw as SyncPushRequest;
    const results: SyncPushResponse['results'] = [];
    for (const change of changes) {
      const key = `${change.entity}|${change.id}`;
      const existing = user.rows.get(key);
      if (existing && existing.updatedAt > change.updatedAt) {
        results.push({
          entity: change.entity,
          id: change.id,
          status: 'stale',
          serverSeq: existing.serverSeq,
        });
        continue;
      }
      if (existing && existing.updatedAt === change.updatedAt) {
        results.push({
          entity: change.entity,
          id: change.id,
          status: 'accepted',
          serverSeq: existing.serverSeq,
        });
        continue;
      }
      // V3 (docs/V3-PLAN.md §2): a row someone else wrote only lets the owner change its own fields.
      const stored = existing?.payload;
      if (stored && typeof stored.authorId === 'string' && stored.authorId !== stored.ownerId) {
        const writable = OWNER_WRITABLE_FIELDS[change.entity] ?? [];
        const incoming = change.payload;
        const touchesOthers =
          incoming === null ||
          Object.keys({ ...stored, ...incoming }).some(
            (k) =>
              !writable.includes(k) && JSON.stringify(stored[k]) !== JSON.stringify(incoming[k]),
          );
        if (touchesOthers) {
          results.push({
            entity: change.entity,
            id: change.id,
            status: 'rejected',
            reason: 'read_only',
            current: existing as SyncPulledChange,
          });
          continue;
        }
        user.seq += 1;
        const merged: Record<string, unknown> = { ...stored };
        for (const k of writable) merged[k] = incoming[k];
        user.rows.set(key, { ...change, payload: merged, serverSeq: user.seq });
        results.push({
          entity: change.entity,
          id: change.id,
          status: 'accepted',
          serverSeq: user.seq,
        });
        continue;
      }
      user.seq += 1;
      // The owner always comes from the token, never from the payload.
      const payload =
        change.payload === null
          ? null
          : {
              ...change.payload,
              ...(typeof change.payload.ownerId === 'string' ? { ownerId: user.id } : {}),
              ...(typeof change.payload.createdBy === 'string' ? { createdBy: user.id } : {}),
              ...(typeof change.payload.authorId === 'string' ? { authorId: user.id } : {}),
            };
      user.rows.set(key, { ...change, payload, serverSeq: user.seq });
      results.push({
        entity: change.entity,
        id: change.id,
        status: 'accepted',
        serverSeq: user.seq,
      });
    }
    return { results, serverTime: new Date(this.clock.nowMs()).toISOString() };
  }

  private pull(user: User, since: number, limit: number): SyncPullResponse {
    const all = [...user.rows.values()]
      .filter((r) => r.serverSeq > since)
      .sort((a, b) => a.serverSeq - b.serverSeq);
    const page = all.slice(0, limit);
    return {
      changes: page as SyncPulledChange[],
      nextSince: page.length > 0 ? (page[page.length - 1] as StoredRow).serverSeq : since,
      hasMore: all.length > page.length,
      serverTime: new Date(this.clock.nowMs()).toISOString(),
    };
  }
}
