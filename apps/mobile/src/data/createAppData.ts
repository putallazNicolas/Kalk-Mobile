import {
  createSqliteRepositories,
  createSyncStore,
  SyncEngine,
  type Repositories,
} from '@gym/core';

import { transportFetch } from '../lib/account/authClient';
import { API_URL } from '../lib/account/config';
import { tokenStore } from '../lib/account/tokenStore';
import { seedPreviewCoachData } from '../lib/coach/preview';
import { createExpoNetwork } from '../lib/sync/network';
import { openExpoSqliteDriver } from './expoSqliteDriver';
import { createQueue, serializeMethods, serializeRepositories } from './serializeRepositories';

export interface AppData {
  repositories: Repositories;
  engine: SyncEngine;
}

/**
 * Opens the on-device SQLite database, runs pending migrations, seeds the exercise catalog
 * (idempotent) and returns the repositories plus the sync engine over the same database. Every
 * mutation is persisted immediately. The engine is created, not started: `SyncProvider` starts it.
 */
export async function createAppData(): Promise<AppData> {
  const driver = await openExpoSqliteDriver();
  const repos = await createSqliteRepositories(driver);
  await seedPreviewCoachData(repos);
  // One queue for both: the sync store writes in transactions on the same connection (and flips
  // the flag that keeps remote rows out of the outbox), so it must not interleave with a repo write.
  const enqueue = createQueue();
  const store = serializeMethods(createSyncStore(driver), enqueue);
  const engine = new SyncEngine({
    store,
    transport: { baseUrl: API_URL, fetch: transportFetch },
    tokens: tokenStore,
    network: createExpoNetwork(),
  });
  // The first render already knows how many workouts are left without an account.
  await engine.refresh().catch((error: unknown) => {
    console.error('Failed to read the sync state', error);
  });
  return { repositories: serializeRepositories(repos, enqueue), engine };
}
