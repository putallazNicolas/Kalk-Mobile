import type { CoachClient, Repositories } from '@gym/core';

/** Native builds have no preview data: the web preview (`preview.web.ts`) fakes coach data. */
export const previewCoachClient: CoachClient | null = null;

export async function seedPreviewCoachData(_repos: Repositories): Promise<void> {
  // Nothing: only the web preview seeds anything.
}
