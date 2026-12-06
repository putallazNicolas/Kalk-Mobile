/**
 * V2 contracts shared by the app and the API (apps/api): code login and sync (docs/V2-PLAN.md).
 * Owned by the orchestrator.
 */
import type { ID, ISODateString } from './entities';

// ---------------------------------------------------------------------------
// Auth (docs/V2-PLAN.md §3)
// ---------------------------------------------------------------------------

export const LOGIN_CODE_LENGTH = 6;
export const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
/** Wrong attempts allowed for one code; the 5th wrong one deletes it. */
export const LOGIN_CODE_MAX_ATTEMPTS = 5;
/** Code requests per email and per IP in RATE_LIMIT_WINDOW_MS. Past it, the answer stays neutral. */
export const RATE_LIMIT_PER_EMAIL = 5;
export const RATE_LIMIT_PER_IP = 20;
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;

export type AuthLocale = 'es' | 'en';

/** POST /auth/code */
export interface AuthCodeRequest {
  email: string;
  locale: AuthLocale;
}
/**
 * Always 200 with `ok: true` (neutral: it never says whether the email exists or a limit was hit).
 * `testMode` + `code` only in the deployed test environment (EMAIL_MODE "reveal") for TEST_EMAILS;
 * impossible in production.
 */
export interface AuthCodeResponse {
  ok: true;
  testMode?: true;
  code?: string;
}

/** POST /auth/verify */
export interface AuthVerifyRequest {
  email: string;
  code: string;
  deviceId: string;
}

export interface AuthUser {
  id: ID;
  email: string;
}

/** 200 of /auth/verify and /auth/refresh. Tokens are opaque; the phone keeps them in expo-secure-store. */
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: ISODateString;
  refreshExpiresAt: ISODateString;
  user: AuthUser;
}

/** POST /auth/refresh: rotates the refresh token (a reused one revokes the whole family). */
export interface AuthRefreshRequest {
  refreshToken: string;
}

/**
 * Error bodies: `{ error: ApiErrorCode }`. "invalid_code" covers wrong, expired, reused and missing
 * codes alike (neutral).
 */
export type ApiErrorCode =
  'invalid_request' | 'invalid_code' | 'invalid_refresh' | 'unauthorized' | 'too_many_changes';

/** Login providers: only "email" now; "apple" joins later in V2 with no migration. */
export type AuthProvider = 'email' | 'apple';

// ---------------------------------------------------------------------------
// Sync (docs/V2-PLAN.md §4–§6)
// ---------------------------------------------------------------------------

export const SYNC_ENTITIES = [
  'exercise',
  'routine',
  'routineWeek',
  'routineDay',
  'plannedExercise',
  'plannedGroup',
  'workout',
  'workoutExercise',
  'workoutGroup',
  'workoutSet',
  'accessory',
  'workoutSetAccessory',
  'exerciseAccessory',
  'setting',
] as const;
/**
 * A syncable table. Composite-key rows use a stable derived id: workoutSetAccessory
 * "<workoutSetId>:<accessoryId>", exerciseAccessory "<exerciseId>:<accessoryId>", setting "<key>".
 */
export type SyncEntity = (typeof SYNC_ENTITIES)[number];

/**
 * Hybrid logical clock stamp: "<ISO UTC ms>#<counter, 4 digits>@<deviceId>", e.g.
 * "2026-12-06T14:02:11.120Z#0003@dev-1". Stamps compare as plain strings (ISO is fixed width);
 * the deviceId breaks exact ties. The server clamps a stamp more than HLC_MAX_DRIFT_MS ahead of
 * its own clock to its clock before comparing.
 */
export type Hlc = string;
export const HLC_MAX_DRIFT_MS = 5 * 60 * 1000;

/** One row as it travels. `payload` is the row's own fields (null for a tombstone). */
export interface SyncChange {
  entity: SyncEntity;
  id: ID;
  updatedAt: Hlc;
  /** Tombstone: set means deleted everywhere. Never a physical delete (except account deletion). */
  deletedAt: ISODateString | null;
  payload: Record<string, unknown> | null;
}

export const SYNC_PUSH_MAX_CHANGES = 500;
export const SYNC_PULL_MAX_LIMIT = 500;

/** POST /sync/push */
export interface SyncPushRequest {
  deviceId: string;
  changes: SyncChange[];
}

/**
 * accepted: stored, or already stored with that exact stamp (idempotent resend).
 * stale: the server has a newer edit; the phone gets it on the next pull.
 * rejected: another owner's row or an invalid one; the rest of the batch goes on.
 */
export type SyncPushStatus = 'accepted' | 'stale' | 'rejected';

export interface SyncPushResult {
  entity: SyncEntity;
  id: ID;
  status: SyncPushStatus;
  /** The row's serverSeq after the push (accepted or stale). */
  serverSeq?: number;
  reason?: string;
}

export interface SyncPushResponse {
  results: SyncPushResult[];
  /** Server clock, so phones can correct their HLC. */
  serverTime: ISODateString;
}

/** A pulled row: what was pushed (last write wins) plus the server's order. */
export interface SyncPulledChange extends SyncChange {
  /** Strictly increasing per user (users.seq). */
  serverSeq: number;
}

/** GET /sync/pull?since=<serverSeq>&limit=<n ≤ SYNC_PULL_MAX_LIMIT>, ordered by serverSeq. */
export interface SyncPullResponse {
  changes: SyncPulledChange[];
  /** Cursor for the next call (the last serverSeq returned, or `since` when empty). */
  nextSince: number;
  hasMore: boolean;
  serverTime: ISODateString;
}

// ---------------------------------------------------------------------------
// Client sync state (docs/V2-PLAN.md §8)
// ---------------------------------------------------------------------------

/** Workouts that can be finished without an account; then registration is asked (only online). */
export const FREE_WORKOUTS_WITHOUT_ACCOUNT = 3;

/** For the indicator the designer will draw (S11). */
export type SyncStatus = 'todoSubido' | 'pendiente' | 'sinSeñal' | 'error';

export interface SyncSnapshot {
  status: SyncStatus;
  /** Last time every pending change was uploaded. */
  lastBackupAt?: ISODateString;
  /** Changes waiting in the outbox. */
  pending: number;
  /** Logged in (an account id is stored on the phone, even with expired tokens). */
  hasAccount: boolean;
  /** No account, ≥ FREE_WORKOUTS_WITHOUT_ACCOUNT finished workouts and online. Never true offline. */
  registroRequerido: boolean;
  /** First-login upload in progress (resumable). */
  firstUpload?: { sent: number; total: number };
  /** Last error, short and technical (for diagnostics, not shown as is). */
  lastError?: string;
}
