import {
  FREE_WORKOUTS_WITHOUT_ACCOUNT,
  SYNC_PULL_MAX_LIMIT,
  SYNC_PUSH_MAX_CHANGES,
  type AuthRefreshRequest,
  type AuthSession,
  type SyncBootstrapResponse,
  type SyncPullResponse,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncSnapshot,
  type SyncStatus,
  type SyncWorkoutResponse,
  type WorkoutDownloadResult,
} from '../contracts';
import type { SyncStore } from '../sqlite/syncStore';

/**
 * Client sync engine (docs/V2-PLAN.md §8). Platform-agnostic: everything it touches is injected
 * (HTTP, tokens, network, clock, local store), so it runs the same on iOS, Android and in tests.
 * It never blocks or awaits inside a local write: the hooks return at once and the work runs in
 * the background, one run at a time.
 */

// ---------------------------------------------------------------------------
// Injected pieces
// ---------------------------------------------------------------------------

/** What the engine needs from `createSyncStore` (see sqlite/syncStore.ts). */
export type SyncEngineStore = Pick<
  SyncStore,
  | 'getState'
  | 'updateState'
  | 'pendingCount'
  | 'readPending'
  | 'markSent'
  | 'applyRemote'
  | 'restoreFromServer'
  | 'assignAccount'
  | 'applyBootstrap'
  | 'applyWorkoutDownload'
  | 'workoutLocalState'
  | 'workoutUploadCounts'
  | 'wipeLocalData'
>;

/** The minimal slice of `fetch` the engine uses (React Native's global `fetch` fits). */
export type FetchLike = (
  url: string,
  init: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    headers: Record<string, string>;
    body?: string;
  },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface SyncTransport {
  /** e.g. "https://api.example.com" (no trailing slash needed). */
  baseUrl: string;
  fetch: FetchLike;
}

/** Where the phone keeps the session (expo-secure-store in the app). */
export interface TokenStore {
  load(): Promise<AuthSession | null>;
  save(session: AuthSession): Promise<void>;
  clear(): Promise<void>;
}

export interface SyncNetwork {
  isOnline(): boolean | Promise<boolean>;
  /** Called with the new state whenever connectivity changes. Returns the unsubscribe. */
  subscribe(listener: (online: boolean) => void): () => void;
}

export interface SyncClock {
  nowMs(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

// This package compiles without DOM or Node typings: timers come from the runtime's globals.
const timers = globalThis as unknown as {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export const systemClock: SyncClock = {
  nowMs: () => Date.now(),
  setTimeout: (fn, ms) => timers.setTimeout(fn, ms),
  clearTimeout: (handle) => timers.clearTimeout(handle),
};

export interface SyncEngineOptions {
  store: SyncEngineStore;
  transport: SyncTransport;
  tokens: TokenStore;
  network: SyncNetwork;
  clock?: SyncClock;
  /** Changes per push request (default and maximum SYNC_PUSH_MAX_CHANGES). */
  batchSize?: number;
  /** Rows per pull request (default and maximum SYNC_PULL_MAX_LIMIT). */
  pullLimit?: number;
  /** Periodic check while the app is open (default 60 s). */
  tickMs?: number;
  /** Retry delays after a failure, in ms; the last one repeats (default 1 s ... 60 s). */
  backoffMs?: number[];
  /** Consecutive failures before the state becomes `error` (default 3). */
  errorAfterFailures?: number;
}

export interface LogoutResult {
  /** False when changes are still pending and `force` was not set: nothing was done. */
  loggedOut: boolean;
  pending: number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Tokens rejected and the refresh failed: the user has to log in again. Data is untouched. */
export class SyncAuthError extends Error {}
/** The request did not reach the server or the server failed (retry with backoff). */
export class SyncNetworkError extends Error {}
/** The server refused the request for good (4xx other than 401). */
export class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(`http ${status}${code ? ` ${code}` : ''}`);
  }
}

const REFRESH_MARGIN_MS = 30_000;
const DEFAULT_BACKOFF = [1_000, 2_000, 5_000, 15_000, 60_000];

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

export class SyncEngine {
  private readonly store: SyncEngineStore;
  private readonly transport: SyncTransport;
  private readonly tokens: TokenStore;
  private readonly network: SyncNetwork;
  private readonly clock: SyncClock;
  private readonly batchSize: number;
  private readonly pullLimit: number;
  private readonly tickMs: number;
  private readonly backoff: number[];
  private readonly errorAfter: number;

  private listeners = new Set<(snapshot: SyncSnapshot) => void>();
  private snapshot: SyncSnapshot = {
    status: 'todoSubido',
    pending: 0,
    hasAccount: false,
    registroRequerido: false,
    guestWorkoutsUsed: 0,
  };
  private online = true;
  private reachable = true;
  /**
   * The API answered the last time it was asked (a sync run or `checkServer`). The account is only
   * required when it did: no server is the same as no signal, and a workout is never blocked.
   */
  private serverConfirmed = false;
  private started = false;
  private unsubscribeNetwork: (() => void) | undefined;
  private tickHandle: unknown;
  private retryHandle: unknown;
  private running: Promise<void> | null = null;
  private runAgain = false;
  private failures = 0;
  private lastError: string | undefined;
  private serverTimeMs: number | undefined;
  private refreshing: Promise<AuthSession> | null = null;
  /** Serializes the counter updates (read-modify-write) of `onWorkoutStarted`. */
  private counterChain: Promise<unknown> = Promise.resolve();

  constructor(options: SyncEngineOptions) {
    this.store = options.store;
    this.transport = options.transport;
    this.tokens = options.tokens;
    this.network = options.network;
    this.clock = options.clock ?? systemClock;
    this.batchSize = Math.min(options.batchSize ?? SYNC_PUSH_MAX_CHANGES, SYNC_PUSH_MAX_CHANGES);
    this.pullLimit = Math.min(options.pullLimit ?? SYNC_PULL_MAX_LIMIT, SYNC_PULL_MAX_LIMIT);
    this.tickMs = options.tickMs ?? 60_000;
    this.backoff = options.backoffMs ?? DEFAULT_BACKOFF;
    this.errorAfter = options.errorAfterFailures ?? 3;
  }

  // -- observable state -------------------------------------------------------

  getSnapshot(): SyncSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: SyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Recomputes the snapshot from the store and the engine's own state. */
  async refresh(): Promise<SyncSnapshot> {
    this.online = await this.network.isOnline();
    const [state, pending] = await Promise.all([this.store.getState(), this.store.pendingCount()]);
    const hasAccount = state.accountId !== '';
    // «N de M entrenos»: a workout is sent once none of its rows is pending.
    let firstUpload: SyncSnapshot['firstUpload'];
    if (state.firstUploadTotal !== undefined) {
      const { pending: unsent } = await this.store.workoutUploadCounts();
      const total = state.firstUploadTotal;
      firstUpload = { sent: Math.min(total, Math.max(0, total - unsent)), total };
    }
    let status: SyncStatus = 'todoSubido';
    if (this.lastError !== undefined && this.failures >= this.errorAfter) status = 'error';
    else if (this.lastError === 'auth') status = 'error';
    else if (pending > 0 && (!this.online || !this.reachable)) status = 'sinSeñal';
    else if (pending > 0) status = 'pendiente';
    const next: SyncSnapshot = {
      status,
      pending,
      hasAccount,
      registroRequerido:
        !hasAccount &&
        state.workoutsWithoutAccount >= FREE_WORKOUTS_WITHOUT_ACCOUNT &&
        this.online &&
        this.serverConfirmed,
      guestWorkoutsUsed: state.workoutsWithoutAccount,
      ...(state.lastBackupAt === undefined ? {} : { lastBackupAt: state.lastBackupAt }),
      ...(state.bootstrap === undefined
        ? {}
        : { bootstrap: { received: state.bootstrap.received, total: state.bootstrap.total } }),
      ...(firstUpload === undefined ? {} : { firstUpload }),
      ...(state.pendingAccountGate ? { pendingAccountGate: true } : {}),
      ...(state.welcomeSeen ? { welcomeSeen: true } : {}),
      ...(state.merged === undefined ? {} : { merged: { ...state.merged } }),
      ...(this.lastError === undefined ? {} : { lastError: this.lastError }),
    };
    if (JSON.stringify(next) !== JSON.stringify(this.snapshot)) {
      this.snapshot = next;
      for (const listener of this.listeners) listener(next);
    }
    return this.snapshot;
  }

  // -- lifecycle --------------------------------------------------------------

  /** Starts listening to the network and the periodic tick, then syncs if there is work. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.online = await this.network.isOnline();
    this.unsubscribeNetwork = this.network.subscribe((online) => {
      this.online = online;
      if (online) this.reachable = true;
      else this.serverConfirmed = false;
      void this.refresh().catch(() => undefined);
      if (online) this.requestSync();
    });
    const state = await this.store.getState();
    const pending = await this.store.pendingCount();
    // A first upload interrupted (app closed) continues from the outbox with the totals stored at
    // login; a database from before they were stored falls back to what is left.
    if (
      state.accountId !== '' &&
      state.lastBackupAt === undefined &&
      state.firstUploadTotal === undefined &&
      pending > 0
    ) {
      await this.store.updateState({
        firstUploadTotal: (await this.store.workoutUploadCounts()).pending,
      });
    }
    await this.refresh();
    this.scheduleTick();
    this.requestSync();
  }

  stop(): void {
    this.started = false;
    this.unsubscribeNetwork?.();
    this.unsubscribeNetwork = undefined;
    if (this.tickHandle !== undefined) this.clock.clearTimeout(this.tickHandle);
    if (this.retryHandle !== undefined) this.clock.clearTimeout(this.retryHandle);
    this.tickHandle = undefined;
    this.retryHandle = undefined;
  }

  // -- triggers (never awaited by the caller's write) --------------------------

  onForeground(): void {
    this.requestSync();
  }

  onOnline(): void {
    this.online = true;
    this.reachable = true;
    this.requestSync();
  }

  /**
   * Asks the API (`GET /health`, at most `timeoutMs`) whether it answers, and refreshes the snapshot:
   * `registroRequerido` needs a server that answered, not only a network. Never throws.
   */
  async checkServer(timeoutMs = 3000): Promise<boolean> {
    let ok = false;
    try {
      this.online = await this.network.isOnline();
      if (this.online) {
        let handle: unknown;
        const timeout = new Promise<null>((resolve) => {
          handle = this.clock.setTimeout(() => resolve(null), timeoutMs);
        });
        const request = this.transport
          .fetch(this.transport.baseUrl.replace(/\/+$/, '') + '/health', {
            method: 'GET',
            headers: { Accept: 'application/json' },
          })
          .then((res) => res.status === 200)
          .catch(() => false);
        const answer = await Promise.race([request, timeout]);
        this.clock.clearTimeout(handle);
        ok = answer === true;
      }
    } catch {
      ok = false;
    }
    this.serverConfirmed = ok;
    if (ok) this.reachable = true;
    await this.refresh().catch(() => undefined);
    return ok;
  }

  /**
   * Call when a workout is STARTED (V2 counts starts, not finishes): counts it while there is no
   * account, then syncs.
   */
  onWorkoutStarted(): void {
    this.counterChain = this.counterChain
      .then(async () => {
        const state = await this.store.getState();
        if (state.accountId === '') {
          await this.store.updateState({
            workoutsWithoutAccount: state.workoutsWithoutAccount + 1,
          });
        }
        await this.refresh();
      })
      .catch(() => undefined);
    this.requestSync();
  }

  /** Fire-and-forget: starts a run (or marks one more pass if running). */
  requestSync(): void {
    void this.syncNow().catch(() => undefined);
  }

  /**
   * Runs a sync and resolves when it ends. Single-flight: while one is running, callers share it
   * (and one more pass is made at the end, so a change made meanwhile is not left behind).
   */
  syncNow(): Promise<void> {
    if (this.running) {
      this.runAgain = true;
      return this.running;
    }
    if (this.retryHandle !== undefined) {
      this.clock.clearTimeout(this.retryHandle);
      this.retryHandle = undefined;
    }
    const run = (async () => {
      try {
        let ok = true;
        do {
          this.runAgain = false;
          ok = await this.runOnce();
          // After a failure the backoff timer decides when to try again, not the next request.
        } while (this.runAgain && ok);
      } finally {
        this.running = null;
      }
    })();
    this.running = run;
    return run;
  }

  // -- account ---------------------------------------------------------------

  /**
   * First login (the session comes from /auth/verify): keeps the tokens, gives the local rows to
   * the account, pulls what the account already has (another phone) and pushes everything in
   * batches. Progress is the outbox itself, so an interrupted upload resumes by itself.
   */
  async login(session: AuthSession): Promise<void> {
    await this.tokens.save(session);
    const phoneWorkouts = (await this.store.workoutUploadCounts()).total;
    await this.store.assignAccount(session.user.id);
    await this.store.updateState({
      pendingAccountGate: false,
      firstUploadTotal: phoneWorkouts,
      loginPhoneWorkouts: phoneWorkouts,
      loginAccountWorkouts: null,
    });
    this.lastError = undefined;
    this.failures = 0;
    this.reachable = true;
    await this.refresh();
    await this.syncNow();
  }

  /**
   * Ends the session. With changes still pending and no `force`, nothing happens and the pending
   * count comes back so the app can warn. Otherwise the phone goes back to a fresh install (the
   * account's data is in the account): tokens, rows, outbox, digests and sync state are wiped and
   * the catalog seed comes back. A phone without an account is never wiped (nothing to log out of).
   */
  async logout(options: { force?: boolean } = {}): Promise<LogoutResult> {
    const state = await this.store.getState();
    const pending = await this.store.pendingCount();
    if (state.accountId === '' || (pending > 0 && !options.force)) {
      return { loggedOut: false, pending };
    }
    await this.tokens.clear();
    if (this.retryHandle !== undefined) {
      this.clock.clearTimeout(this.retryHandle);
      this.retryHandle = undefined;
    }
    // A run in flight cannot reach the server any more; let it end before the wipe.
    await this.running?.catch(() => undefined);
    await this.store.wipeLocalData();
    this.lastError = undefined;
    this.failures = 0;
    await this.refresh();
    return { loggedOut: true, pending };
  }

  /** The app showed «Listo · se juntaron» (A4): the `merged` mark goes away. */
  async acknowledgeMerged(): Promise<void> {
    await this.store.updateState({ merged: null });
    await this.refresh();
  }

  /** The welcome (A1) was answered: it is never shown again. */
  async markWelcomeSeen(): Promise<void> {
    await this.store.updateState({ welcomeSeen: true });
    await this.refresh();
  }

  /** The app started a workout offline over the free allowance (or showed the gate again). */
  async setPendingAccountGate(on: boolean): Promise<void> {
    await this.store.updateState({ pendingAccountGate: on });
    await this.refresh();
  }

  /**
   * Brings one workout that is only in the account complete (every row), so it can be opened and
   * edited. "offline" when there is no signal: the digest and the mark stay as they are.
   */
  async downloadWorkout(workoutId: string): Promise<WorkoutDownloadResult> {
    try {
      if ((await this.store.workoutLocalState(workoutId)) === 'complete') return 'alreadyLocal';
      if ((await this.store.getState()).accountId === '') return 'error';
      if (!(await this.network.isOnline())) return 'offline';
      return await this.fetchWorkout(workoutId);
    } catch (error) {
      if (error instanceof SyncNetworkError) {
        this.reachable = false;
        return 'offline';
      }
      if (error instanceof SyncHttpError && error.status === 404) return 'notFound';
      return 'error';
    }
  }

  // -- internals ---------------------------------------------------------------

  private scheduleTick(): void {
    if (!this.started) return;
    this.tickHandle = this.clock.setTimeout(() => {
      void (async () => {
        try {
          const snapshot = await this.refresh();
          if (snapshot.pending > 0) this.requestSync();
        } catch {
          // ignored: the next tick tries again
        }
        this.scheduleTick();
      })();
    }, this.tickMs);
  }

  /** Resolves false when the run failed (a retry is already scheduled when it makes sense). */
  private async runOnce(): Promise<boolean> {
    try {
      const state = await this.store.getState();
      if (state.accountId === '') {
        // Over the allowance, ask the server each tick so the account is asked for ("Volvió la
        // señal") only once it really answers.
        if (state.workoutsWithoutAccount >= FREE_WORKOUTS_WITHOUT_ACCOUNT) await this.checkServer();
        else await this.refresh();
        return true;
      }
      if (!(await this.network.isOnline())) {
        this.online = false;
        await this.refresh();
        return true;
      }
      this.online = true;
      await this.refresh();
      // A new account (or an empty phone) starts with the bootstrap (newest workouts complete,
      // older ones as digests); an interrupted one resumes from its stored cursor.
      if (state.since === 0 || state.bootstrap !== undefined) await this.bootstrap();
      await this.push();
      await this.pull();
      const pending = await this.store.pendingCount();
      if (pending === 0) {
        await this.store.updateState({ lastBackupAt: new Date(this.clock.nowMs()).toISOString() });
        // C-3a: the login joined this phone's workouts with the account's.
        const login = await this.store.getState();
        const phoneWorkouts = login.loginPhoneWorkouts;
        const accountWorkouts = login.loginAccountWorkouts;
        await this.store.updateState({
          firstUploadTotal: null,
          loginPhoneWorkouts: null,
          loginAccountWorkouts: null,
          ...(phoneWorkouts !== undefined &&
          accountWorkouts !== undefined &&
          phoneWorkouts > 0 &&
          accountWorkouts > 0
            ? { merged: { phoneWorkouts, accountWorkouts } }
            : {}),
        });
      }
      this.failures = 0;
      this.lastError = undefined;
      this.reachable = true;
      this.serverConfirmed = true;
      await this.refresh();
      return true;
    } catch (error) {
      await this.handleFailure(error);
      return false;
    }
  }

  private async handleFailure(error: unknown): Promise<void> {
    if (error instanceof SyncAuthError) {
      this.lastError = 'auth';
      await this.refresh().catch(() => undefined);
      return; // needs a new login; nothing to retry
    }
    this.failures += 1;
    if (error instanceof SyncHttpError && error.status < 500 && error.status !== 429) {
      this.lastError = error.message;
      this.failures = Math.max(this.failures, this.errorAfter);
      await this.refresh().catch(() => undefined);
      return; // the server refused it for good
    }
    if (error instanceof SyncNetworkError) {
      this.reachable = false;
      this.serverConfirmed = false;
    }
    this.lastError = error instanceof Error ? error.message : 'sync failed';
    await this.refresh().catch(() => undefined);
    if (!this.started) return;
    const delay = this.backoff[Math.min(this.failures - 1, this.backoff.length - 1)] ?? 60_000;
    this.retryHandle = this.clock.setTimeout(() => {
      this.retryHandle = undefined;
      this.requestSync();
    }, delay);
  }

  private async push(): Promise<void> {
    for (;;) {
      const changes = await this.store.readPending(this.batchSize, this.serverTimeMs);
      if (changes.length === 0) return;
      const state = await this.store.getState();
      const body: SyncPushRequest = { deviceId: state.deviceId, changes };
      const response = await this.request<SyncPushResponse>('POST', '/sync/push', body);
      this.noteServerTime(response.serverTime);
      const answered = new Set(response.results.map((r) => `${r.entity}:${r.id}`));
      const done = changes.filter((c) => answered.has(`${c.entity}:${c.id}`));
      await this.store.markSent(done);
      // V3 (docs/V3-PLAN.md §2): a row a coach wrote came back read-only with the server's version:
      // restore it and forget the local change (the server is the writer, nothing echoes).
      for (const result of response.results) {
        if (result.status === 'rejected' && result.reason === 'read_only' && result.current) {
          await this.store.restoreFromServer(result.current);
        }
      }
      await this.refresh();
      if (done.length === 0) return; // the server answered nothing: do not loop forever
    }
  }

  private async pull(): Promise<void> {
    for (;;) {
      const { since } = await this.store.getState();
      const response = await this.request<SyncPullResponse>(
        'GET',
        `/sync/pull?since=${since}&limit=${this.pullLimit}`,
      );
      this.noteServerTime(response.serverTime);
      const result = await this.store.applyRemote(response.changes);
      // A workout that was only in the account has news: it comes complete right away, before the
      // cursor moves (a failure repeats this page).
      for (const workoutId of result.touchedOnlyInAccount) {
        try {
          await this.fetchWorkout(workoutId);
        } catch (error) {
          if (!(error instanceof SyncHttpError && error.status === 404)) throw error;
        }
      }
      await this.store.updateState({ since: response.nextSince });
      if (!response.hasMore) return;
    }
  }

  private async bootstrap(): Promise<void> {
    for (;;) {
      const { bootstrap } = await this.store.getState();
      const cursor = bootstrap?.cursor;
      const page = await this.request<SyncBootstrapResponse>(
        'GET',
        `/sync/bootstrap?limit=${this.pullLimit}${
          cursor === undefined ? '' : `&cursor=${encodeURIComponent(cursor)}`
        }`,
      );
      this.noteServerTime(page.serverTime);
      await this.store.applyBootstrap(page);
      await this.refresh();
      if (!page.hasMore) {
        if ((await this.store.getState()).loginPhoneWorkouts !== undefined) {
          await this.store.updateState({ loginAccountWorkouts: page.totalWorkouts });
        }
        return;
      }
    }
  }

  private async fetchWorkout(workoutId: string): Promise<WorkoutDownloadResult> {
    const response = await this.request<SyncWorkoutResponse>(
      'GET',
      `/sync/workouts/${encodeURIComponent(workoutId)}`,
    );
    this.noteServerTime(response.serverTime);
    await this.store.applyWorkoutDownload(workoutId, response.changes);
    return 'downloaded';
  }

  private noteServerTime(serverTime: string): void {
    const ms = Date.parse(serverTime);
    if (!Number.isNaN(ms)) this.serverTimeMs = ms;
  }

  // -- HTTP with tokens -----------------------------------------------------------

  private async send(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    accessToken?: string,
  ): Promise<{ status: number; json: unknown }> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (accessToken !== undefined) headers.authorization = `Bearer ${accessToken}`;
    let res: Awaited<ReturnType<FetchLike>>;
    try {
      res = await this.transport.fetch(this.transport.baseUrl.replace(/\/+$/, '') + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new SyncNetworkError(error instanceof Error ? error.message : 'network error');
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // empty or invalid body
    }
    return { status: res.status, json };
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let session = await this.tokens.load();
    if (!session) throw new SyncAuthError('no session');
    if (Date.parse(session.accessExpiresAt) - this.clock.nowMs() < REFRESH_MARGIN_MS) {
      session = await this.refreshSession(session);
    }
    let res = await this.send(method, path, body, session.accessToken);
    if (res.status === 401) {
      session = await this.refreshSession(session);
      res = await this.send(method, path, body, session.accessToken);
      if (res.status === 401) throw new SyncAuthError('unauthorized');
    }
    if (res.status >= 200 && res.status < 300) return res.json as T;
    const code =
      typeof res.json === 'object' && res.json !== null && 'error' in res.json
        ? String((res.json as { error: unknown }).error)
        : undefined;
    if (res.status >= 500 || res.status === 429) throw new SyncNetworkError(`http ${res.status}`);
    throw new SyncHttpError(res.status, code);
  }

  /**
   * The access token for other API clients (the coach client): refreshed when about to expire (or
   * `forceRefresh`, after a 401), through the same single-flight refresh as the engine. Null when
   * there is no session or it was refused; rejects with SyncNetworkError when offline.
   */
  async getAccessToken(forceRefresh = false): Promise<string | null> {
    const session = await this.tokens.load();
    if (!session) return null;
    try {
      const fresh =
        forceRefresh || Date.parse(session.accessExpiresAt) - this.clock.nowMs() < REFRESH_MARGIN_MS
          ? await this.refreshSession(session)
          : session;
      return fresh.accessToken;
    } catch (error) {
      if (error instanceof SyncAuthError) return null;
      throw error;
    }
  }

  /** One refresh at a time; the rotated refresh token is saved before anything else uses it. */
  private refreshSession(current: AuthSession): Promise<AuthSession> {
    if (this.refreshing) return this.refreshing;
    const attempt = (async () => {
      const latest = (await this.tokens.load()) ?? current;
      const request: AuthRefreshRequest = { refreshToken: latest.refreshToken };
      const res = await this.send('POST', '/auth/refresh', request);
      if (res.status >= 500 || res.status === 429) throw new SyncNetworkError(`http ${res.status}`);
      if (res.status !== 200) throw new SyncAuthError('refresh refused');
      const session = res.json as AuthSession;
      await this.tokens.save(session);
      return session;
    })();
    this.refreshing = attempt;
    const clear = () => {
      this.refreshing = null;
    };
    attempt.then(clear, clear);
    return attempt;
  }
}
