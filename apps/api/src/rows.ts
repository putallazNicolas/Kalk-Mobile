import type { SyncEntity, SyncPulledChange } from '@gym/core';

/** Columns every read of `sync_rows` for the phones selects. */
export const ROW_COLUMNS = 'entity, id, payload, updated_at, deleted_at, server_seq, workout_id';

export interface StoredRow {
  entity: SyncEntity;
  id: string;
  payload: string | null;
  updated_at: string;
  deleted_at: string | null;
  server_seq: number;
  workout_id: string | null;
}

export function rowToChange(r: StoredRow): SyncPulledChange {
  return {
    entity: r.entity,
    id: r.id,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    payload: r.payload === null ? null : (JSON.parse(r.payload) as Record<string, unknown>),
    ...(r.workout_id === null ? {} : { workoutId: r.workout_id }),
    serverSeq: r.server_seq,
  };
}
