import type { Repositories } from '@gym/core';

export type Enqueue = <T>(task: () => Promise<T>) => Promise<T>;

/** One queue: tasks run one at a time, in call order, whatever happened to the previous one. */
export function createQueue(): Enqueue {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** Wraps every method of `target` so it goes through `enqueue`. */
export function serializeMethods<R extends object>(target: R, enqueue: Enqueue): R {
  return new Proxy(target, {
    get(object, prop, receiver) {
      const value: unknown = Reflect.get(object, prop, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) =>
        enqueue(() => (value as (...a: unknown[]) => Promise<unknown>).apply(object, args));
    },
  });
}

/**
 * Wraps every repository method so calls run one at a time, in call order.
 *
 * expo-sqlite's `withTransactionAsync` is not exclusive: a query issued from elsewhere while a
 * transaction is open runs inside that transaction. The UI fires overlapping writes (e.g. an
 * input's blur save and the ✓ tap), so we queue them. Repository methods never call other public
 * repository methods, so the queue cannot deadlock.
 *
 * `enqueue` is shared with the sync store (same database, same queue): see createAppData.
 */
export function serializeRepositories(
  repos: Repositories,
  enqueue: Enqueue = createQueue(),
): Repositories {
  const wrap = <R extends object>(repo: R): R => serializeMethods(repo, enqueue);

  return {
    exercises: wrap(repos.exercises),
    routines: wrap(repos.routines),
    workouts: wrap(repos.workouts),
    settings: wrap(repos.settings),
    accessories: wrap(repos.accessories),
    comments: wrap(repos.comments),
    backup: wrap(repos.backup),
  };
}
