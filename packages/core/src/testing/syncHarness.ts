import type { AuthSession, Repositories } from '../contracts';
import { createSqliteRepositories, createSyncStore, type SyncStore } from '../sqlite';
import {
  SyncEngine,
  type SyncClock,
  type SyncEngineOptions,
  type SyncNetwork,
  type TokenStore,
} from '../sync/engine';
import { createSqlJsDriver } from './sqlJsDriver';

/** Test-only pieces to run sync engines (fake or real server) like a phone would. */

export class ManualClock implements SyncClock {
  private now = Date.now();
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private next = 1;
  nowMs = () => this.now;
  setTimeout = (fn: () => void, ms: number) => {
    const id = this.next++;
    this.timers.push({ at: this.now + ms, fn, id });
    return id;
  };
  clearTimeout = (handle: unknown) => {
    this.timers = this.timers.filter((t) => t.id !== handle);
  };
  get timerCount() {
    return this.timers.length;
  }
  /** Moves time forward, firing due timers in order, letting async work settle between them. */
  async advance(ms: number): Promise<void> {
    const end = this.now + ms;
    for (;;) {
      const due = this.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.now = Math.max(this.now, due.at);
      due.fn();
      await settle();
    }
    this.now = end;
  }
}

const timers = globalThis as unknown as {
  setTimeout(fn: () => void, ms: number): unknown;
  setImmediate(fn: () => void): unknown;
};
export const realDelay = (ms: number) =>
  new Promise<void>((resolve) => timers.setTimeout(resolve, ms));

export const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
  await new Promise<void>((resolve) => timers.setImmediate(resolve));
};

export class FakeNetwork implements SyncNetwork {
  online = true;
  private listeners = new Set<(online: boolean) => void>();
  isOnline = () => this.online;
  subscribe = (listener: (online: boolean) => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  set(online: boolean) {
    this.online = online;
    for (const l of this.listeners) l(online);
  }
}

export class MemoryTokens implements TokenStore {
  session: AuthSession | null = null;
  load = async () => this.session;
  save = async (s: AuthSession) => {
    this.session = s;
  };
  clear = async () => {
    this.session = null;
  };
}

export interface Client {
  repos: Repositories;
  store: SyncStore;
  engine: SyncEngine;
  network: FakeNetwork;
  tokens: MemoryTokens;
  driver: Awaited<ReturnType<typeof createSqlJsDriver>>;
}

/** A phone. Pass an existing client's `driver`/`tokens` to simulate the app being reopened. */
export async function phone(
  server: { fetch: SyncEngineOptions['transport']['fetch']; baseUrl?: string },
  clock: ManualClock,
  options: Partial<SyncEngineOptions> & {
    driver?: Client['driver'];
    tokens?: MemoryTokens;
    network?: FakeNetwork;
  } = {},
): Promise<Client> {
  const driver = options.driver ?? (await createSqlJsDriver());
  const repos = await createSqliteRepositories(driver);
  const store = createSyncStore(driver);
  const network = options.network ?? new FakeNetwork();
  const tokens = options.tokens ?? new MemoryTokens();
  const engine = new SyncEngine({
    store,
    transport: { baseUrl: server.baseUrl ?? 'https://api.test', fetch: server.fetch },
    tokens,
    network,
    clock,
    ...options,
  });
  return { repos, store, engine, network, tokens, driver };
}
