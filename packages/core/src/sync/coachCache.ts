import type { CoachFailure, CoachResult } from './coachClient';

/**
 * What a coach screen shows (docs/V3-PLAN.md §7). `stale: false` = just fetched, current. `stale:
 * true` = the last good answer, kept because the request could not be made now (offline, server
 * down, rate limit): the screen must say "Sin señal" with `fetchedAt` and never present it as current.
 */
export interface CoachView<T> {
  data: T;
  /** When `data` was fetched (ISO). */
  fetchedAt: string;
  stale: boolean;
}

/** Failures after which an old answer is still worth showing (marked stale). */
const KEEP_STALE: readonly CoachFailure[] = ['offline', 'rate_limited', 'error'];

export interface CoachCache {
  /**
   * Runs `fetch` and remembers a success. On a failure that says nothing about the data (offline,
   * rate limit, error) returns the remembered answer marked stale, if any. "unauthorized" and
   * "not_found" (logged out, link ended) drop the entry: nobody else's data is kept after that.
   */
  load<T>(key: string, fetch: () => Promise<CoachResult<T>>): Promise<CoachResult<CoachView<T>>>;
  /** The remembered answer for going back without waiting: always `stale: true` until `load` runs. */
  peek<T>(key: string): CoachView<T> | null;
  /** Drops every entry of `prefix` (after a write), or all of them. */
  invalidate(prefix?: string): void;
  /** Logout: nothing of other people's data stays in memory. */
  clear(): void;
}

export interface CoachCacheOptions {
  nowMs?: () => number;
  /** Oldest entries go first beyond this many (the list and the latest files). Default 30. */
  maxEntries?: number;
}

/** Memory only, never persisted: the data belongs to other people. */
export function createCoachCache(options: CoachCacheOptions = {}): CoachCache {
  const nowMs = options.nowMs ?? (() => Date.now());
  const max = options.maxEntries ?? 30;
  // Map keeps insertion order: re-setting a key moves it to the end (most recent).
  const entries = new Map<string, { data: unknown; fetchedAt: string }>();

  return {
    async load<T>(key: string, fetch: () => Promise<CoachResult<T>>) {
      const result = await fetch();
      if (result.ok) {
        const fetchedAt = new Date(nowMs()).toISOString();
        entries.delete(key);
        entries.set(key, { data: result.value, fetchedAt });
        while (entries.size > max) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
        return { ok: true, value: { data: result.value, fetchedAt, stale: false } };
      }
      if (!KEEP_STALE.includes(result.reason)) {
        if (result.reason === 'unauthorized') entries.clear();
        else entries.delete(key);
        return result;
      }
      const kept = entries.get(key);
      if (!kept) return result;
      return { ok: true, value: { data: kept.data as T, fetchedAt: kept.fetchedAt, stale: true } };
    },
    peek<T>(key: string) {
      const kept = entries.get(key);
      return kept ? { data: kept.data as T, fetchedAt: kept.fetchedAt, stale: true } : null;
    },
    invalidate(prefix) {
      for (const key of [...entries.keys()]) {
        if (prefix === undefined || key.startsWith(prefix)) entries.delete(key);
      }
    },
    clear() {
      entries.clear();
    },
  };
}
