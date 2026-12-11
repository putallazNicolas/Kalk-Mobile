import type { CoachLink } from '@gym/core';

import { kv } from '../account/kv';

/** The coaches this phone knew the last time it saw the list of links: {coach id, name}. */
const KNOWN_KEY = 'coach-known-coaches';
/** The one-time notice still to show: who stopped being the coach. */
const NOTICE_KEY = 'coach-cut-notice';

export interface KnownCoach {
  userId: string;
  name: string;
}

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await kv.get(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  try {
    await kv.set(key, JSON.stringify(value));
  } catch {
    // Best effort: without it the notice just does not appear.
  }
}

/** Coaches that were known and are not in `current` any more; the ones the person left do not count. */
export function droppedCoaches(
  known: readonly KnownCoach[],
  current: readonly KnownCoach[],
): KnownCoach[] {
  const now = new Set(current.map((c) => c.userId));
  return known.filter((c) => !now.has(c.userId));
}

const toKnown = (links: readonly CoachLink[]): KnownCoach[] =>
  links.map((l) => ({ userId: l.other.userId, name: l.other.displayName }));

/**
 * Compares the fresh list of coaches with the remembered one: whoever disappeared (and the person did
 * not leave) is queued as a notice. Remembers the new list. Call it only with a list that is current.
 */
export async function reconcileCoaches(links: readonly CoachLink[]): Promise<KnownCoach[]> {
  const known = await read<KnownCoach[]>(KNOWN_KEY, []);
  const current = toKnown(links);
  const gone = droppedCoaches(known, current);
  await write(KNOWN_KEY, current);
  if (gone.length === 0) return pendingNotice();
  const queued = await read<KnownCoach[]>(NOTICE_KEY, []);
  const all = [...queued, ...gone.filter((g) => !queued.some((q) => q.userId === g.userId))];
  await write(NOTICE_KEY, all);
  return all;
}

/** Adds a coach to the remembered list (on accepting). */
export async function rememberCoach(coach: KnownCoach): Promise<void> {
  const known = await read<KnownCoach[]>(KNOWN_KEY, []);
  if (known.some((k) => k.userId === coach.userId)) return;
  await write(KNOWN_KEY, [...known, coach]);
}

/** The person left this coach: it must not become a «dejó de ser tu profe» notice. */
export async function forgetCoach(userId: string): Promise<void> {
  const known = await read<KnownCoach[]>(KNOWN_KEY, []);
  await write(
    KNOWN_KEY,
    known.filter((k) => k.userId !== userId),
  );
}

export function pendingNotice(): Promise<KnownCoach[]> {
  return read<KnownCoach[]>(NOTICE_KEY, []);
}

/** «OK»: seen on this device, it does not come back. */
export async function dismissNotice(): Promise<void> {
  await write(NOTICE_KEY, []);
}

/** A phone without an account (signed out and wiped) remembers nothing of anybody's coaches. */
export async function clearCoachMemory(): Promise<void> {
  try {
    await kv.remove(KNOWN_KEY);
    await kv.remove(NOTICE_KEY);
  } catch {
    // Best effort.
  }
}
