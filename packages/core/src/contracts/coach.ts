/**
 * V3 contracts: coach–student links, invites, assigned programs, follow-up and comments
 * (docs/V3-PLAN.md). Shared by the app and the API (apps/api). Owned by the orchestrator.
 */
import type { ID, ISODateString } from './entities';
import type { SyncPulledChange, WorkoutDigest } from './sync';

// ---------------------------------------------------------------------------
// Profile (docs/V3-PLAN.md §3)
// ---------------------------------------------------------------------------

/** Trimmed, 1..DISPLAY_NAME_MAX_LENGTH chars. Without one, the email's local part is shown. */
export const DISPLAY_NAME_MAX_LENGTH = 40;

/** PUT /me/profile (request and 200 response). */
export interface ProfileUpdate {
  displayName: string;
}

/** The other side of a link, as each one sees it. */
export interface PersonSummary {
  userId: ID;
  displayName: string;
  email: string;
}

// ---------------------------------------------------------------------------
// Invites and links (docs/V3-PLAN.md §3, PR feat/api-vinculos)
// ---------------------------------------------------------------------------

/** Unambiguous alphabet (no 0/O/1/I/L). */
export const INVITE_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const INVITE_CODE_LENGTH = 8;
export const INVITE_DEFAULT_TTL_DAYS = 7;
export const INVITE_MAX_TTL_DAYS = 30;
export const INVITE_MAX_USES = 50;
/** Lookups, accepts and rejects per account / per IP in RATE_LIMIT_WINDOW_MS (sync.ts). */
export const INVITE_RATE_LIMIT_PER_USER = 10;
export const INVITE_RATE_LIMIT_PER_IP = 30;

/**
 * Shown as "K7QM-4TZP"; accepted with or without the dash, in any case. Only its hash is stored, so
 * the code comes back once, in the 201 of POST /coach/invites.
 */
export function normalizeInviteCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== INVITE_CODE_LENGTH) return null;
  for (const ch of code) if (!INVITE_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** POST /coach/invites. Defaults: maxUses 1, expiresInDays INVITE_DEFAULT_TTL_DAYS. */
export interface CreateInviteRequest {
  /** 1..INVITE_MAX_USES. */
  maxUses?: number;
  /** 1..INVITE_MAX_TTL_DAYS. */
  expiresInDays?: number;
}

export interface CoachInvite {
  id: ID;
  maxUses: number;
  uses: number;
  expiresAt: ISODateString;
  revokedAt?: ISODateString;
  createdAt: ISODateString;
  /** Responses so far (single-use invites: at most one). */
  accepted: number;
  rejected: number;
}

/** 201 of POST /coach/invites: the only time the code travels. */
export interface CreateInviteResponse extends CoachInvite {
  /** Formatted, "K7QM-4TZP". */
  code: string;
  /** `${SITE_URL}/i/<code without dash>`. */
  url: string;
}

/** GET /coach/invites */
export interface CoachInvitesResponse {
  invites: CoachInvite[];
}

/**
 * GET /invites/:code (preview before accepting). Invalid, expired, revoked and used-up codes are
 * all `404 not_found`; over the limit, `429 rate_limited`.
 */
export interface InvitePreview {
  coach: { displayName: string };
  expiresAt: ISODateString;
}

export const LINK_STATUSES = ['active', 'ended'] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];

export interface CoachLink {
  id: ID;
  status: LinkStatus;
  createdAt: ISODateString;
  endedAt?: ISODateString;
  /** The other side: the coach when listed asStudent, the student when listed asCoach. */
  other: PersonSummary;
}

/** 200 of POST /invites/:code/accept (also when the link already existed: no use is spent). */
export interface AcceptInviteResponse {
  link: CoachLink;
}

/** GET /links: active links only. DELETE /links/:id ends one, from either side (204). */
export interface LinksResponse {
  asCoach: CoachLink[];
  asStudent: CoachLink[];
}

// ---------------------------------------------------------------------------
// Assigned programs (docs/V3-PLAN.md §1, §4, PR feat/api-programas-asignados)
// ---------------------------------------------------------------------------

/** Students per POST /coach/assignments. */
export const ASSIGN_MAX_STUDENTS = 50;

/**
 * A whole routine tree as the coach sends it. Ids are the coach's (template ids, or the assigned
 * ids returned by GET when editing); the server prefixes them with `<assignmentId>:`. Field rules
 * are the same as the local ones (RoutineDay, PlannedExercise, PlannedGroup, PlannedSet).
 */
export interface ProgramDoc {
  name: string;
  weeks: ProgramWeekDoc[];
  /**
   * The coach's own exercises the program uses (non-`seed-*` exerciseIds), copied to the student's
   * catalog as `cx:<studentId>:<coachId>:<exerciseId>`. Catalog ones (`seed-*`) are never sent.
   */
  exercises: ProgramExerciseDoc[];
}

export interface ProgramWeekDoc {
  id: ID;
  name?: string;
  days: ProgramDayDoc[];
}

export interface ProgramDayDoc {
  id: ID;
  name: string;
  groups: { id: ID; restBetweenExercisesSeconds: number; restBetweenRoundsSeconds: number }[];
  exercises: {
    id: ID;
    exerciseId: ID;
    groupId?: ID;
    repsMode: 'same' | 'perSet';
    plannedSets: { reps: string; durationSeconds?: number }[];
    restSeconds?: number;
  }[];
}

/** The fields of the coach's Exercise that travel (notes stay the coach's). */
export interface ProgramExerciseDoc {
  id: ID;
  name: string;
  muscleGroup: string;
  secondaryMuscleGroups?: string[];
  equipment?: string;
  trackingType: 'reps' | 'time';
  usesLoad?: boolean;
  movementPattern: string;
}

/** POST /coach/assignments: one independent copy per student, each with an active link. */
export interface AssignProgramRequest {
  studentIds: ID[];
  /** The coach's template routine, to know where the copies came from. */
  sourceRoutineId?: ID;
  program: ProgramDoc;
}

export interface ProgramAssignment {
  id: ID;
  studentId: ID;
  /** = id: the student's routine row is the assignment. */
  routineId: ID;
  sourceRoutineId?: ID;
  name: string;
  /** Bumps on every PUT. */
  version: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** 201 of POST /coach/assignments. Any student without an active link fails the whole call (404). */
export interface AssignProgramResponse {
  assignments: ProgramAssignment[];
}

/** GET /coach/students/:studentId/assignments (only the caller's). */
export interface AssignmentsResponse {
  assignments: ProgramAssignment[];
}

/** GET /coach/assignments/:id */
export interface AssignmentDetailResponse {
  assignment: ProgramAssignment;
  program: ProgramDoc;
}

/** PUT /coach/assignments/:id. 409 `version_conflict` when baseVersion is not the current one. */
export interface UpdateAssignmentRequest {
  baseVersion: number;
  program: ProgramDoc;
}

export interface UpdateAssignmentResponse {
  assignment: ProgramAssignment;
}

/**
 * Fields the owner may still change on a row someone else wrote (author_id ≠ owner_id). Any other
 * change (or a tombstone) is rejected with reason "read_only" and the stored row in `current`.
 */
export const OWNER_WRITABLE_FIELDS: Readonly<Partial<Record<string, readonly string[]>>> = {
  routine: ['isActive', 'archived'],
  workoutComment: ['readAt'],
};

// ---------------------------------------------------------------------------
// "What changed" (docs/V3-PLAN.md §5)
// ---------------------------------------------------------------------------

export interface PlanDiffSetChange {
  setIndex: number;
  planned: string;
  done: string;
}

export interface PlanDiffExerciseSets {
  plannedExerciseId: ID;
  exerciseId: ID;
  /** Sets beyond the plan ("+ Serie"). */
  added: number;
  /** Planned sets not completed (or removed). */
  missing: number;
  /** Completed reps outside the planned value/range; AMRAP and free text never count. */
  repsChanged: PlanDiffSetChange[];
  /** Completed seconds different from the planned target. */
  durationChanged: PlanDiffSetChange[];
}

/** Computed by `computePlanDiff` in @gym/core from the workout rows alone (its snapshots). */
export interface WorkoutPlanDiff {
  addedExercises: { workoutExerciseId: ID; exerciseId: ID }[];
  removedExercises: { plannedExerciseId: ID; exerciseId: ID }[];
  skippedExercises: { plannedExerciseId: ID; exerciseId: ID }[];
  swappedExercises: { plannedExerciseId: ID; from: ID; to: ID }[];
  /** Only exercises with at least one change. */
  sets: PlanDiffExerciseSets[];
  reordered: boolean;
  groupsChanged: boolean;
  /** No change at all. */
  asPlanned: boolean;
}

// ---------------------------------------------------------------------------
// Follow-up and comments (docs/V3-PLAN.md §3, PR feat/api-seguimiento)
// ---------------------------------------------------------------------------

export const COMMENT_MAX_LENGTH = 1000;

/**
 * Sync entity "workoutComment": owner = the student, author = the coach. Not workout-scoped, so a
 * bootstrap sends every comment even when its workout comes as a digest.
 */
export interface WorkoutComment {
  id: ID;
  workoutId: ID;
  authorId: ID;
  /** The coach's name when written (kept after the link ends or the coach leaves). */
  authorName: string;
  /** Trimmed, 1..COMMENT_MAX_LENGTH. */
  text: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  /** Set by the student (the only field they write). */
  readAt?: ISODateString;
  deletedAt?: ISODateString;
}

/** GET /coach/students?since=<ISO>: `since` = start of "this week" in the client's time zone. */
export interface CoachStudent extends PersonSummary {
  linkId: ID;
  linkedAt: ISODateString;
  lastWorkoutAt?: ISODateString;
  /** Live workouts started at or after `since`. */
  workoutsSince: number;
}

export interface CoachStudentsResponse {
  students: CoachStudent[];
}

export const COACH_WORKOUTS_PAGE_MAX = 50;

/** One workout in the student's file. */
export interface CoachWorkoutItem {
  digest: WorkoutDigest;
  /** Routine workouts with a snapshot; null otherwise. */
  planDiff: WorkoutPlanDiff | null;
  /** Workout.notes. */
  notes?: string;
  /** The caller's comments only. */
  comments: WorkoutComment[];
}

/** GET /coach/students/:id/workouts?cursor=&limit= (newest first). */
export interface CoachWorkoutsResponse {
  workouts: CoachWorkoutItem[];
  cursor?: string;
  hasMore: boolean;
}

/** GET /coach/students/:id/workouts/:workoutId */
export interface CoachWorkoutDetailResponse {
  changes: SyncPulledChange[];
  planDiff: WorkoutPlanDiff | null;
  comments: WorkoutComment[];
}

/** POST /coach/workouts/:workoutId/comments and PATCH /coach/comments/:id */
export interface CommentRequest {
  text: string;
}

export interface CommentResponse {
  comment: WorkoutComment;
}

/** Events the server will push later (docs/V3-PLAN.md §10). `notify` is a no-op in V3. */
export type NotificationEvent =
  | { kind: 'programAssigned'; assignmentId: ID; coachId: ID }
  | { kind: 'programUpdated'; assignmentId: ID; coachId: ID }
  | { kind: 'commentAdded'; commentId: ID; workoutId: ID; coachId: ID }
  | { kind: 'workoutFinished'; workoutId: ID; studentId: ID };
