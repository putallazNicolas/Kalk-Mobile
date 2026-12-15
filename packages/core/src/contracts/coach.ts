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

/** GET /me/profile: `displayName` is null until the person sets one (never the email fallback). */
export interface ProfileRead {
  displayName: string | null;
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

/**
 * S12-Profe P-2a (approved 11 Dec): one invite per person, single use, valid INVITE_TTL_HOURS. The
 * code is "KLK-" + INVITE_CODE_LENGTH characters from this alphabet (no 0/O or 1/I, easy to
 * dictate), e.g. "KLK-4829" or "KLK-7HPX"; the link is `${SITE_URL}/i/KLK4829`.
 */
export const INVITE_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const INVITE_CODE_LENGTH = 4;
export const INVITE_CODE_PREFIX = 'KLK';
export const INVITE_TTL_HOURS = 24;
/** The coach-only name that helps recognize the invite (P2). Trimmed, 0..DISPLAY_NAME_MAX_LENGTH. */
export const INVITE_LABEL_MAX_LENGTH = 40;
/** Lookups, accepts and rejects per account / per IP in RATE_LIMIT_WINDOW_MS (sync.ts). */
export const INVITE_RATE_LIMIT_PER_USER = 10;
export const INVITE_RATE_LIMIT_PER_IP = 30;

/**
 * The 4 characters of a code typed or pasted in any form ("klk-4829", "KLK4829", "4829"), or null.
 * Live codes are unique; the coach sees them in the invite list, so they are stored as is (with
 * 32⁴ ≈ 10⁶ codes a hash would not protect them).
 */
export function normalizeInviteCode(input: string): string | null {
  let code = input.replace(/[\s-]/g, '').toUpperCase();
  if (
    code.startsWith(INVITE_CODE_PREFIX) &&
    code.length === INVITE_CODE_PREFIX.length + INVITE_CODE_LENGTH
  ) {
    code = code.slice(INVITE_CODE_PREFIX.length);
  }
  if (code.length !== INVITE_CODE_LENGTH) return null;
  for (const ch of code) if (!INVITE_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** "KLK-4829", as shown and dictated. */
export function formatInviteCode(code: string): string {
  return `${INVITE_CODE_PREFIX}-${code}`;
}

/** "KLK4829", as in the link. */
export function inviteLinkCode(code: string): string {
  return `${INVITE_CODE_PREFIX}${code}`;
}

/** POST /coach/invites. Also POST /coach/invites/:id/renew (same label, new code; the old one is revoked). */
export interface CreateInviteRequest {
  label?: string;
}

export const INVITE_STATUSES = ['pending', 'accepted', 'rejected', 'expired', 'revoked'] as const;
/** P2 shows pending, accepted, expired (with «Renovar») and cancelled (= revoked). */
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export interface CoachInvite {
  id: ID;
  label?: string;
  /** "KLK-4829". */
  code: string;
  /** `${SITE_URL}/i/KLK4829`. */
  url: string;
  status: InviteStatus;
  expiresAt: ISODateString;
  createdAt: ISODateString;
  /** When accepted or rejected. */
  respondedAt?: ISODateString;
}

/** 201 of POST /coach/invites and POST /coach/invites/:id/renew. */
export type CreateInviteResponse = CoachInvite;

/** GET /coach/invites (newest first). DELETE /coach/invites/:id cancels a pending one (204). */
export interface CoachInvitesResponse {
  invites: CoachInvite[];
}

/**
 * GET /invites/:code (P3, logged in, before accepting). Invalid, expired, revoked and used codes
 * are all `404 not_found`; over the limit, `429 rate_limited`.
 */
export interface InvitePreview {
  coach: { displayName: string };
  expiresAt: ISODateString;
}

/**
 * GET /invites/:code/status: public (no login), for the site's /i/<code> page. Says only whether the
 * code can still be accepted, never who invites. Rate-limited per IP like the rest.
 */
export interface InviteStatusResponse {
  valid: boolean;
}

/**
 * POST /invites/:code/accept. `consent` must be true: the student accepts explicitly (P3) that the
 * coach sees all their routines and workouts; the link stores the date (CoachLink.consentAt).
 */
export interface AcceptInviteRequest {
  consent: true;
}

export const LINK_STATUSES = ['active', 'ended'] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];

export interface CoachLink {
  id: ID;
  status: LinkStatus;
  createdAt: ISODateString;
  /** When the student accepted what the coach sees (P3). */
  consentAt: ISODateString;
  endedAt?: ISODateString;
  /** The other side: the coach when listed asStudent, the student when listed asCoach. */
  other: PersonSummary;
}

/** 200 of POST /invites/:code/accept (also when the link already existed: the invite is still used). */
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
    /**
     * `weightKg`: the coach's planned load per set (S12 «Lucía: 3 × 5 · 100 kg»), optional. Kept in
     * the PlannedExercise payload; the local app reads it once the S12 screens arrive.
     */
    plannedSets: { reps: string; durationSeconds?: number; weightKg?: number }[];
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
  /** 0-based week the student starts on (S12 AssignReview «semana de inicio»). Default 0. */
  startWeek?: number;
  program: ProgramDoc;
}

export interface ProgramAssignment {
  id: ID;
  studentId: ID;
  /** = id: the student's routine row is the assignment. */
  routineId: ID;
  sourceRoutineId?: ID;
  startWeek: number;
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
  /** Completed weight different from the coach's planned weightKg (only when planned). */
  weightChanged: PlanDiffSetChange[];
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
  /**
   * The coach's name when written. When the link ends, the server deletes (tombstones) that
   * coach's comments (S12 «Cortar el vínculo»).
   */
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
  /** Name of the student's most recent live workout (with `lastWorkoutAt`). */
  lastWorkoutName?: string;
  /** The caller's active program for this student (their active routine authored by the caller). */
  programName?: string;
  /** Days per week that program asks for (the busiest week); with `programName`. */
  weeklyTarget?: number;
  /**
   * Panel W2 «Entrenos sin mirar»: start of the newest workout of this student the caller has
   * opened (`POST /coach/students/:id/seen`). Per coach and student; absent = never opened one.
   */
  lastSeenWorkoutAt?: ISODateString;
  /** Live workouts started after `lastSeenWorkoutAt` (all of them when it is absent). */
  unseenWorkouts?: number;
}

export interface CoachStudentsResponse {
  students: CoachStudent[];
}

/**
 * POST /coach/students/:studentId/seen — the coach opened a workout of that student. Only moves
 * forward: an older `workoutStartedAt` leaves the stored value as it is. Gated by `canCoach`.
 */
export interface MarkWorkoutSeenRequest {
  workoutStartedAt: ISODateString;
}

export interface MarkWorkoutSeenResponse {
  lastSeenWorkoutAt: ISODateString;
}

export const COACH_WORKOUTS_PAGE_MAX = 50;

/**
 * Where a routine (or a workout's routine) comes from, from the calling coach's point of view
 * (S12 StudentProfile: TUYA · ASIGNADA / DE JUAN / DE OTRO PROFE).
 */
export type RoutineOrigin = 'mine' | 'student' | 'otherCoach';

/**
 * One workout in the student's file. The coach sees EVERY workout of the student (S12, approved
 * 11 Dec), also the ones done with other routines or free.
 */
export interface CoachWorkoutItem {
  digest: WorkoutDigest;
  /** Routine workouts with a snapshot; null otherwise (free, or older than v3). */
  planDiff: WorkoutPlanDiff | null;
  /**
   * «Fuera del programa»: not done with a program this coach assigned (another coach's, the
   * student's own routine, or a free workout).
   */
  outsideProgram: boolean;
  /** The assignment it was done with, when it was one of the caller's. */
  assignmentId?: ID;
  /** Workout.notes. */
  notes?: string;
  /** The caller's comments only (another coach's stay between them and the student). */
  comments: WorkoutComment[];
}

/**
 * GET /coach/students/:id/routines: every live routine of the student, read-only except the
 * caller's own assignments (`editable`), as ProgramDoc trees.
 */
export interface CoachStudentRoutine {
  routineId: ID;
  origin: RoutineOrigin;
  /** Only origin "mine". */
  assignmentId?: ID;
  /** The other coach's name for "otherCoach" (Routine.authorName). */
  authorName?: string;
  isActive: boolean;
  archived: boolean;
  /** true only for origin "mine". */
  editable: boolean;
  program: ProgramDoc;
}

export interface CoachStudentRoutinesResponse {
  routines: CoachStudentRoutine[];
}

/** GET /coach/students/:id/exercises: the student's exercises in use, with the fixed note (S10). */
export interface CoachStudentExercise {
  exerciseId: ID;
  name: string;
  /** Exercise.notes («nota fija»). */
  notes?: string;
}

export interface CoachStudentExercisesResponse {
  exercises: CoachStudentExercise[];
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
  outsideProgram: boolean;
  /** The caller's comments only. */
  comments: WorkoutComment[];
}

/** POST /coach/workouts/:workoutId/comments and PATCH /coach/comments/:id */
export interface CommentRequest {
  text: string;
}

export interface CommentResponse {
  comment: WorkoutComment;
}

/** GET /coach/students/:id/records: personal bests of the student per exercise, from the digests. */
export interface CoachStudentRecord {
  exerciseId: ID;
  maxWeightKg: { value: number; workoutId: ID; achievedAt: ISODateString } | null;
  maxE1rmKg: { value: number; workoutId: ID; achievedAt: ISODateString } | null;
}
export interface CoachStudentRecordsResponse {
  records: CoachStudentRecord[];
}

/** GET /coach/students/:id/progress?exerciseId=: one point per workout with completed sets, oldest first. */
export interface CoachStudentProgressPoint {
  workoutId: ID;
  startedAt: ISODateString;
  maxWeightKg: number;
  maxE1rmKg: number;
  volumeKg: number;
  completedSets: number;
  /** Reps of the heaviest set of that session (pairs with `maxWeightKg`); absent for timed work. */
  bestSetReps?: number;
}
export interface CoachStudentProgressResponse {
  exerciseId: ID;
  points: CoachStudentProgressPoint[];
}

/** Events the server will push later (docs/V3-PLAN.md §10). `notify` is a no-op in V3. */
export type NotificationEvent =
  | { kind: 'programAssigned'; assignmentId: ID; coachId: ID }
  | { kind: 'programUpdated'; assignmentId: ID; coachId: ID }
  | { kind: 'commentAdded'; commentId: ID; workoutId: ID; coachId: ID }
  | { kind: 'workoutFinished'; workoutId: ID; studentId: ID }
  | { kind: 'inviteAccepted'; inviteId: ID; studentId: ID };
