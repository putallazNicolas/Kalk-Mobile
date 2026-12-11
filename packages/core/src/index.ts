/**
 * Public API of @gym/core. The mobile app imports only from here.
 */
export * from './contracts';
export * from './utils';
export {
  clampPlannedDuration,
  formatDurationLabel,
  normalizeReps,
  plannedRepsForSet,
  plannedRepsToNumber,
  summarizePlannedSets,
} from './plan';
export * from './labels';
export { mergeFixedNotes } from './mergeFixedNotes';
export { groupKind, groupLabels, groupLetter, type GroupLabelInfo } from './groups';
export { executionOrder } from './executionOrder';
export { computePlanDiff, type PlannedDayForDiff } from './planDiff';
export * from './seed';
export {
  duplicateAsMine,
  listNewPrograms,
  listWorkoutComments,
  workoutsWithUnreadComments,
  type WorkoutCommentView,
} from './coachLocal';
export {
  createCoachClient,
  type CoachClient,
  type CoachFailure,
  type CoachResult,
  type CoachTokenSource,
  type ProfileRead,
  type WorkoutsPageOptions,
} from './sync/coachClient';
export {
  createCoachCache,
  type CoachCache,
  type CoachCacheOptions,
  type CoachView,
} from './sync/coachCache';
export * from './sync/engine';
export {
  AuthRequestError,
  createAuthClient,
  type AuthClient,
  type AuthDeleteAccountResult,
  type AuthVerifyResult,
} from './sync/authClient';
export {
  computeWorkoutDigest,
  digestFromSyncRows,
  type DigestSyncRow,
  type WorkoutDigestInput,
} from './sync/digest';
export { compareHlc, formatHlc, nextHlc, parseHlc, type ParsedHlc } from './sync/hlc';
export { completeWeeks, type WeeksSnapshot } from './weeks';
export * from './memory';
export * from './services';

export * from './sqlite';
