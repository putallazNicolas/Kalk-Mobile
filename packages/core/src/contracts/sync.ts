/**
 * V2 contracts shared by the app and the API (apps/api): code login and sync (docs/V2-PLAN.md).
 * Owned by the orchestrator.
 */
import type { ID, ISODateString, WorkoutKind } from './entities';
import type { WorkoutPlanDiff } from './coach';
import type { BestSet, BestTimeSet } from './services';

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

/**
 * 400 of /auth/verify (design/S11 A3). Only someone who asked for the code sees it, so the reason is
 * safe to give: "wrong" (attemptsLeft > 0), "expired" (also: no code, or already used) and
 * "tooManyAttempts" (the LOGIN_CODE_MAX_ATTEMPTS-th wrong one deleted the code).
 */
export type AuthCodeFailure = 'wrong' | 'expired' | 'tooManyAttempts';
export interface AuthVerifyError {
  error: 'invalid_code';
  reason: AuthCodeFailure;
  /** Only with reason "wrong". */
  attemptsLeft?: number;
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
  | 'invalid_request'
  | 'invalid_code'
  | 'invalid_refresh'
  | 'unauthorized'
  | 'too_many_changes'
  | 'not_found'
  // V3 (docs/V3-PLAN.md §3)
  | 'rate_limited'
  | 'version_conflict';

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
  // V3 (docs/V3-PLAN.md §1): a coach's comment on a workout; the student only writes `readAt`.
  'workoutComment',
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
  /**
   * The workout the row belongs to: required on "workout" (its own id) and on
   * WORKOUT_SCOPED_ENTITIES, absent on everything else. The server groups history by it (bootstrap,
   * digests, GET /sync/workouts/<id>). A tombstone may omit it: the server keeps the one it has.
   */
  workoutId?: ID;
}

/** Rows that belong to one workout (its history). Everything else is "not history". */
export const WORKOUT_SCOPED_ENTITIES = [
  'workoutExercise',
  'workoutGroup',
  'workoutSet',
  'workoutSetAccessory',
] as const satisfies readonly SyncEntity[];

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
  /**
   * V3: with reason "read_only" (a row someone else wrote, docs/V3-PLAN.md §2), the stored row, so
   * the phone restores it and drops the change.
   */
  current?: SyncPulledChange;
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
// Empty phone: download only the latest (docs/V2-PLAN.md §9, design/S11 A4, approved 6 Dec)
// ---------------------------------------------------------------------------

/** Newest workouts (by startedAt) that a bootstrap sends complete; older ones as digests. */
export const BOOTSTRAP_FULL_WORKOUTS = 4;
/** 2 (V3): adds `planDiff`. Digests of version 1 stay readable; the server recomputes them. */
export const WORKOUT_DIGEST_VERSION = 2;

/** Record-relevant bests of one exercise in one workout, from its completed sets. */
export interface WorkoutDigestBests {
  /** 0 when no completed set has weight and reps. */
  maxWeightKg: number;
  /** Epley; 0 when no completed set has weight and reps. */
  maxE1rmKg: number;
  /**
   * Completed timed sets that no other completed timed set of this exercise in this workout
   * dominates (G2-3a); [] when none. Enough to decide "time" records against this workout.
   */
  timedFront: BestTimeSet[];
}

export interface WorkoutDigestExercise {
  workoutExerciseId: ID;
  exerciseId: ID;
  order: number;
  totalSets: number;
  completedSets: number;
  /** Σ weightKg × reps over completed sets with both values (as WorkoutSummaryExercise). */
  volumeKg: number;
  /** Σ durationSeconds of completed sets. */
  durationSecondsTotal: number;
  skipped: boolean;
  /** As WorkoutSummaryExercise.bestSet / bestTimeSet. */
  bestSet?: BestSet;
  bestTimeSet?: BestTimeSet;
  bests: WorkoutDigestBests;
  /**
   * Only when the workout accessoriesTracked: bests per accessory combination of its completed
   * sets (sorted ids; [] = "sin accesorios"), for AC-4b records.
   */
  byAccessories?: (WorkoutDigestBests & { accessoryIds: ID[] })[];
  /** Today's note (WorkoutExercise.note), for "La última vez" and Progreso. */
  note?: string;
  /** "A1", "B2"… when grouped. */
  groupLabel?: string;
}

/**
 * "Resumen liviano" of a workout an empty phone keeps without its rows (Workout.onlyInAccount):
 * enough for the history, Progreso (e1RM), records and "Anterior" offline. Computed only by
 * `computeWorkoutDigest` in @gym/core (the same stats code the app uses); the API runs it when a
 * workout's rows change and stores the result.
 */
export interface WorkoutDigest {
  /** 1 = before V3 (no `planDiff`). New digests are WORKOUT_DIGEST_VERSION. */
  version: 1 | typeof WORKOUT_DIGEST_VERSION;
  workoutId: ID;
  kind: WorkoutKind;
  name: string;
  startedAt: ISODateString;
  finishedAt?: ISODateString;
  /** As WorkoutSummary.durationSeconds. */
  durationSeconds: number;
  completedSets: number;
  totalSets: number;
  volumeKg: number;
  timedSecondsTotal: number;
  /** Exercises with at least one completed set. */
  exerciseCount: number;
  accessoriesTracked: boolean;
  /** In workout order. */
  exercises: WorkoutDigestExercise[];
  /**
   * V3 (docs/V3-PLAN.md §5): what changed against the plan. Only on routine workouts with a plan
   * snapshot, and only from version 2.
   */
  planDiff?: WorkoutPlanDiff;
}

/**
 * GET /sync/bootstrap?cursor=<opaque>&limit=<n ≤ SYNC_PULL_MAX_LIMIT>: an account's first download
 * to a phone without its data (new phone, or after signing out, which empties the phone). Rows only
 * up to `since`; whatever changes meanwhile comes with the incremental pull afterwards, complete.
 */
export interface SyncBootstrapResponse {
  /**
   * No tombstones. Every live not-history row; every row of the BOOTSTRAP_FULL_WORKOUTS newest
   * workouts (and of any unfinished one); and only the "workout" row of each older workout.
   */
  changes: SyncPulledChange[];
  /** Digests of the older workouts whose "workout" row is in this page. */
  digests: WorkoutDigest[];
  /** Pass back for the next page; undefined on the last page. */
  cursor?: string;
  hasMore: boolean;
  /** users.seq when the bootstrap began (same on every page): the incremental pull starts here. */
  since: number;
  /** Live workouts in the account (for "N de M entrenos"). */
  totalWorkouts: number;
  serverTime: ISODateString;
}

/**
 * GET /sync/workouts/<id>: every live row of one workout, its "workout" row included, to download
 * an old workout complete. 404 `not_found` when missing, deleted or someone else's.
 */
export interface SyncWorkoutResponse {
  changes: SyncPulledChange[];
  serverTime: ISODateString;
}

/** SyncEngine.downloadWorkout: "offline" leaves the digest and the onlyInAccount mark as they are. */
export type WorkoutDownloadResult =
  'downloaded' | 'alreadyLocal' | 'offline' | 'notFound' | 'error';

// ---------------------------------------------------------------------------
// Client sync state (docs/V2-PLAN.md §8)
// ---------------------------------------------------------------------------

/**
 * Workouts that can be STARTED without an account since V2 (design/S11 §2; V1.1 ones don't count).
 * Starting the next one with signal asks for the account; offline it starts anyway.
 */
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
  /**
   * No account, ≥ FREE_WORKOUTS_WITHOUT_ACCOUNT started workouts, online AND the API answered (a sync
   * or `checkServer`). Never true offline or with no server: a workout is never blocked.
   */
  registroRequerido: boolean;
  /**
   * First-login upload in progress (resumable), in WORKOUTS for A4 («N de M entrenos»): a workout
   * counts as sent once none of its rows is pending.
   */
  firstUpload?: { sent: number; total: number };
  /** Bootstrap download in progress (resumable): workouts received (complete or digest) of total. */
  bootstrap?: { received: number; total: number };
  /** Last error, short and technical (for diagnostics, not shown as is). */
  lastError?: string;
  /** Workouts started without an account (design/S11 §2, GuestAllowance). */
  guestWorkoutsUsed: number;
  /** Started the 4th workout offline: ask for the account at the next opening with signal (A7). Absent = false. */
  pendingAccountGate?: boolean;
  /** A1 was answered once (never shown again; the margin keeps asking in Hoy and the Resumen). Absent = false. */
  welcomeSeen?: boolean;
  /**
   * C-3a: the login joined workouts of this phone with the account's; set when that sync ends and
   * kept until the app acknowledges it (A4 «Listo · se juntaron»).
   */
  merged?: { phoneWorkouts: number; accountWorkouts: number };
}
