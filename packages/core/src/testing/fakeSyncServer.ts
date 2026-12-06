/**
 * Test-only in-memory server speaking the V2 protocol (docs/V2-PLAN.md §3-§6): refresh-token
 * rotation, push (idempotent, last write wins by HLC string) and pull by serverSeq. Not exported
 * from the package.
 */
import {
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
  type AuthSession,
  type SyncChange,
  type SyncPulledChange,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncPullResponse,
} from '../contracts';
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
      const query = new Map(
        (request.path.split('?')[1] ?? '')
          .split('&')
          .map((pair) => pair.split('=') as [string, string]),
      );
      return reply(200, this.pull(user, Number(query.get('since')), Number(query.get('limit'))));
    }
    return reply(404, { error: 'not_found' });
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
