import type { Hlc } from '../contracts';

const HLC_PATTERN = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)#(\d{4})@(.+)$/;
const MAX_COUNTER = 9999;

export interface ParsedHlc {
  /** Physical part, Unix ms. */
  ms: number;
  counter: number;
  deviceId: string;
}

/** Splits a stamp; undefined when it is not a well-formed HLC. */
export function parseHlc(hlc: Hlc): ParsedHlc | undefined {
  const match = HLC_PATTERN.exec(hlc);
  if (!match) return undefined;
  const ms = Date.parse(match[1] as string);
  if (Number.isNaN(ms)) return undefined;
  return { ms, counter: Number(match[2]), deviceId: match[3] as string };
}

export function formatHlc(ms: number, counter: number, deviceId: string): Hlc {
  return `${new Date(ms).toISOString()}#${String(counter).padStart(4, '0')}@${deviceId}`;
}

/**
 * The next stamp of this device (docs/V2-PLAN.md §5): the physical part is the max of the phone
 * clock, the last server time seen and the last stamp, so a stamp never goes backwards and a
 * phone with a slow clock is pulled forward. The counter breaks ties inside one millisecond.
 * `lastHlc` is undefined for the first stamp of a device.
 */
export function nextHlc(
  lastHlc: Hlc | undefined,
  nowMs: number,
  serverTimeMs: number | undefined,
  deviceId: string,
): Hlc {
  const last = lastHlc === undefined ? undefined : parseHlc(lastHlc);
  const ms = Math.max(nowMs, serverTimeMs ?? 0, last?.ms ?? 0);
  const counter = last !== undefined && last.ms === ms ? last.counter + 1 : 0;
  if (counter > MAX_COUNTER) {
    // 10000 stamps in one millisecond: move to the next one.
    return formatHlc(ms + 1, 0, deviceId);
  }
  return formatHlc(ms, counter, deviceId);
}

/** Negative when a < b, 0 when equal, positive when a > b. Plain string order, as the server does. */
export function compareHlc(a: Hlc, b: Hlc): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
