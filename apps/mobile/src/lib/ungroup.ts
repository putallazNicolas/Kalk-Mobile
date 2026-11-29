import type { Repositories } from '@gym/core';

import { showUndoToast } from '../components/UndoToast';

import { attempt } from './errors';

/**
 * Dissolves a planned group and offers "Deshacer", which restores the same group with the same
 * members. `memberIds` must be read before the call (they are ungrouped by it).
 */
export async function ungroupWithUndo(
  repos: Repositories,
  groupId: string,
  memberIds: string[],
  onChanged: () => void,
): Promise<boolean> {
  const ok = await attempt(async () => {
    await repos.routines.deletePlannedGroup(groupId);
    return true;
  });
  if (!ok) return false;
  onChanged();
  showUndoToast({
    message: 'Grupo deshecho',
    onUndo: () => {
      void attempt(() => repos.routines.restorePlannedGroup(groupId, memberIds)).then(onChanged);
    },
  });
  return true;
}
