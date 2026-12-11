import type { SyncSnapshot } from '@gym/core';

/** Native: no preview overrides. The web preview has its own file (`previewParams.web.ts`). */
export const PREVIEW_WORKOUT_COUNT: number | null = null;
/** Native: the real platform decides. */
export const PREVIEW_ANDROID = false;
/** Native: the real sync engine decides. */
export const PREVIEW_SYNC: Partial<SyncSnapshot> | null = null;
/** Native: only the database says which workouts are only in the account. */
export const PREVIEW_CLOUD = false;
export const PREVIEW_CLOUD_STATE: 'downloading' | 'error' | undefined = undefined;
/** Native: the real coach API decides. */
export const PREVIEW_COACH: string | null = null;
