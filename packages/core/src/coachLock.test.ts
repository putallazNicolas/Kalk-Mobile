/**
 * V3 (docs/V3-PLAN.md §11): programs and exercises a coach wrote are read-only on the phone, the
 * server's rows are not checked, and the comments only change `readAt`.
 */
import {
  ReadOnlyByCoachError,
  type ID,
  type Repositories,
  type SyncPulledChange,
  type WorkoutComment,
} from './contracts';
import { createInMemoryRepositories } from './memory';
import { createDomainServices } from './services';
import { createSqliteRepositories, createSyncStore } from './sqlite';
import { createSqlJsDriver } from './testing/sqlJsDriver';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const now = () => NOW;
const COACH = 'coach-1';
const LATER = '2099-01-01T00:00:00.000Z#0000@coach:coach-1';

interface Backend {
  name: string;
  make: () => Promise<Repositories>;
}
const BACKENDS: Backend[] = [
  { name: 'in-memory', make: async () => createInMemoryRepositories({ now }) },
  {
    name: 'sqlite',
    make: async () => createSqliteRepositories(await createSqlJsDriver(), { now }),
  },
];

interface Locked {
  repos: Repositories;
  routineId: ID;
  dayId: ID;
  day2Id: ID;
  plannedIds: ID[];
  groupId: ID;
  exerciseId: ID;
  /** An ungrouped planned exercise on day 2. */
  loose: ID;
}

/** A program with 2 days, a superset and a loose exercise, plus a coach's exercise, all locked. */
async function lockedProgram(make: Backend['make']): Promise<Locked> {
  const repos = await make();
  const mine = await repos.exercises.create({ name: 'Mi press', muscleGroup: 'chest' });
  const coachEx = await repos.exercises.create({ name: 'Del profe', muscleGroup: 'back' });
  const routine = await repos.routines.create({ name: 'Programa' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día 1' });
  const day2 = await repos.routines.addDay(routine.id, { name: 'Día 2' });
  const planned = await repos.routines.addPlannedExercises(day.id, [
    { exerciseId: mine.id },
    { exerciseId: coachEx.id },
    { exerciseId: 'seed-squat' },
  ]);
  const [loose] = await repos.routines.addPlannedExercises(day2.id, [{ exerciseId: mine.id }]);
  const group = await repos.routines.createPlannedGroup(day.id, [planned[0]!.id, planned[1]!.id]);
  const snapshot = await repos.backup.snapshot();
  await repos.backup.restore({
    ...snapshot,
    routines: snapshot.routines.map((r) =>
      r.id === routine.id ? { ...r, authorId: COACH, authorName: 'Lucía' } : r,
    ),
    exercises: snapshot.exercises.map((e) => (e.id === coachEx.id ? { ...e, authorId: COACH } : e)),
  });
  return {
    repos,
    routineId: routine.id,
    dayId: day.id,
    day2Id: day2.id,
    plannedIds: planned.map((p) => p.id),
    groupId: group.id,
    exerciseId: coachEx.id,
    loose: loose!.id,
  };
}

describe.each(BACKENDS)('read-only programs and exercises ($name)', ({ make }) => {
  it('exposes readOnly on routines, days and exercises, only when locked', async () => {
    const l = await lockedProgram(make);
    const own = await l.repos.routines.create({ name: 'Mía' });
    await l.repos.routines.addDay(own.id, { name: 'D' });
    const list = await l.repos.routines.list();
    expect(list.find((r) => r.id === l.routineId)).toMatchObject({
      readOnly: true,
      authorName: 'Lucía',
      dayCount: 2,
    });
    expect(list.find((r) => r.id === own.id)?.readOnly).toBeUndefined();
    const detail = await l.repos.routines.getById(l.routineId);
    expect(detail?.readOnly).toBe(true);
    expect(detail?.days.every((d) => d.readOnly === true)).toBe(true);
    expect((await l.repos.routines.getDay(l.dayId))?.readOnly).toBe(true);
    expect((await l.repos.routines.getById(own.id))?.days[0]?.readOnly).toBeUndefined();
    expect((await l.repos.exercises.getById(l.exerciseId))?.readOnly).toBe(true);
    expect((await l.repos.exercises.getByIds([l.exerciseId]))[0]?.readOnly).toBe(true);
    expect((await l.repos.exercises.list()).find((e) => e.id === l.exerciseId)?.readOnly).toBe(
      true,
    );
    expect((await l.repos.exercises.getById('seed-squat'))?.readOnly).toBeUndefined();
  });

  it('throws ReadOnlyByCoachError on every mutating routine path and changes nothing', async () => {
    const l = await lockedProgram(make);
    const r = l.repos.routines;
    const before = await l.repos.backup.snapshot();
    const [p0, p1, p2] = l.plannedIds as [ID, ID, ID];
    const attempts: [string, () => Promise<unknown>][] = [
      ['rename', () => r.update(l.routineId, { name: 'Otro' })],
      ['delete', () => r.delete(l.routineId)],
      ['addDay', () => r.addDay(l.routineId, { name: 'Nuevo' })],
      ['updateDay', () => r.updateDay(l.dayId, { name: 'Otro' })],
      ['deleteDay', () => r.deleteDay(l.dayId)],
      ['reorderDays', () => r.reorderDays(l.routineId, [l.day2Id, l.dayId])],
      ['addPlanned', () => r.addPlannedExercises(l.dayId, [{ exerciseId: 'seed-squat' }])],
      ['updatePlanned', () => r.updatePlannedExercise(p2, { restSeconds: 30 })],
      ['deletePlanned', () => r.deletePlannedExercise(p2)],
      ['reorderPlanned', () => r.reorderPlannedExercises(l.dayId, [p2, p0, p1])],
      ['createGroup', () => r.createPlannedGroup(l.day2Id, [l.loose])],
      ['updateGroup', () => r.updatePlannedGroup(l.groupId, { restBetweenRoundsSeconds: 45 })],
      ['addToGroup', () => r.addToPlannedGroup(l.groupId, [p2])],
      ['removeFromGroup', () => r.removeFromPlannedGroup(p0)],
      ['deleteGroup', () => r.deletePlannedGroup(l.groupId)],
      ['restoreGroup', () => r.restorePlannedGroup(l.groupId, [p0, p1])],
    ];
    for (const [name, attempt] of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(ReadOnlyByCoachError);
      void name;
    }
    expect(await l.repos.backup.snapshot()).toEqual(before);
  });

  it('throws on a coach exercise: edit, archive, delete, fixed note, accessories, tracking type', async () => {
    const l = await lockedProgram(make);
    const e = l.repos.exercises;
    const before = await l.repos.backup.snapshot();
    const err = await e.update(l.exerciseId, { name: 'X' }).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(ReadOnlyByCoachError);
    expect(err).toMatchObject({ entity: 'exercise', id: l.exerciseId });
    await expect(e.archive(l.exerciseId)).rejects.toBeInstanceOf(ReadOnlyByCoachError);
    await expect(e.delete(l.exerciseId)).rejects.toBeInstanceOf(ReadOnlyByCoachError);
    await expect(e.setNotes(l.exerciseId, 'nota')).rejects.toBeInstanceOf(ReadOnlyByCoachError);
    await expect(
      l.repos.accessories.setExerciseAccessories(l.exerciseId, []),
    ).rejects.toBeInstanceOf(ReadOnlyByCoachError);
    await expect(l.repos.accessories.resetExerciseAccessories(l.exerciseId)).rejects.toBeInstanceOf(
      ReadOnlyByCoachError,
    );
    await expect(
      createDomainServices(l.repos, { now }).changeTrackingType(l.exerciseId, {
        trackingType: 'time',
      }),
    ).rejects.toBeInstanceOf(ReadOnlyByCoachError);
    expect(await l.repos.backup.snapshot()).toEqual(before);
  });

  it('still allows activate, archive and unarchive, duplicate, and training', async () => {
    const l = await lockedProgram(make);
    const r = l.repos.routines;
    await r.setActive(l.routineId);
    expect((await r.getActive())?.id).toBe(l.routineId);
    expect((await r.update(l.routineId, { archived: true })).archived).toBe(true);
    expect(await r.getActive()).toBeNull();
    expect((await r.update(l.routineId, { archived: false })).archived).toBe(false);
    await r.setActive(l.routineId);
    await r.setActive(null);

    // a copy is the owner's own program: editable, with no coach behind it
    const copy = await r.duplicate(l.routineId);
    expect(copy.authorName).toBeUndefined();
    const copyDetail = await r.getById(copy.id);
    expect(copyDetail?.readOnly).toBeUndefined();
    await r.update(copy.id, { name: 'Mi copia' });
    await r.addDay(copy.id, { name: 'Extra' });

    // the locked program still trains
    const services = createDomainServices(l.repos, { now });
    const workout = await services.startWorkoutFromDay(l.dayId);
    expect(workout.exercises.length).toBeGreaterThan(0);
  });
});

describe.each(BACKENDS)('workout comments ($name)', ({ make }) => {
  const comment = (over: Partial<WorkoutComment> = {}): WorkoutComment => ({
    id: 'c1',
    workoutId: 'w1',
    authorId: COACH,
    authorName: 'Lucía',
    text: 'Muy bien la sentadilla',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    ...over,
  });

  it('stores pulled comments, lists the live ones oldest first, and marks them read', async () => {
    const repos = await make();
    await repos.comments.upsertFromSync(
      comment({ id: 'c2', createdAt: '2026-12-05T11:00:00.000Z' }),
    );
    await repos.comments.upsertFromSync(comment());
    await repos.comments.upsertFromSync(
      comment({ id: 'c3', deletedAt: '2026-12-06T00:00:00.000Z' }),
    );
    await repos.comments.upsertFromSync(comment({ id: 'c4', workoutId: 'w2' }));
    expect((await repos.comments.listByWorkout('w1')).map((c) => c.id)).toEqual(['c1', 'c2']);
    const read = await repos.comments.markRead('c1');
    expect(read).toEqual(comment({ readAt: NOW.toISOString() }));
    // reading twice keeps the first time
    const again = await repos.comments.markRead('c1');
    expect(again.readAt).toBe(read.readAt);
    expect((await repos.comments.listByWorkout('w1'))[0]?.readAt).toBe(NOW.toISOString());
    await expect(repos.comments.markRead('nope')).rejects.toThrow(/WorkoutComment/);
    // an update from the server replaces it
    await repos.comments.upsertFromSync(
      comment({ text: 'Editado', updatedAt: '2026-12-07T00:00:00.000Z' }),
    );
    expect((await repos.comments.listByWorkout('w1'))[0]?.text).toBe('Editado');
  });

  it('round-trips through backup snapshot and restore', async () => {
    const repos = await make();
    await repos.comments.upsertFromSync(comment());
    const snapshot = await repos.backup.snapshot();
    expect(snapshot.workoutComments).toEqual([comment()]);
    const other = await make();
    await other.backup.restore(snapshot);
    expect(await other.comments.listByWorkout('w1')).toEqual([comment()]);
  });
});

describe('sqlite: pulled rows skip the lock, comments sync only readAt', () => {
  const setup = async () => {
    const driver = await createSqlJsDriver();
    const repos = await createSqliteRepositories(driver, { now });
    const store = createSyncStore(driver, now);
    return { driver, repos, store };
  };
  const pulled = (
    entity: 'routine' | 'workoutComment',
    id: string,
    payload: Record<string, unknown>,
  ): SyncPulledChange => ({
    entity,
    id,
    updatedAt: LATER,
    deletedAt: null,
    payload,
    serverSeq: 1,
  });
  const routinePayload = (over: Record<string, unknown> = {}) => ({
    id: 'asg-1',
    name: 'Del profe',
    isActive: false,
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ownerId: 'user-1',
    createdBy: COACH,
    authorId: COACH,
    authorName: 'Lucía',
    ...over,
  });

  it('applies a pulled assigned program (locked) and unlocks it when the server releases it', async () => {
    const { repos, store } = await setup();
    await store.applyRemote([pulled('routine', 'asg-1', routinePayload())]);
    expect((await repos.routines.getById('asg-1'))?.readOnly).toBe(true);
    await expect(repos.routines.update('asg-1', { name: 'X' })).rejects.toBeInstanceOf(
      ReadOnlyByCoachError,
    );
    // nothing went to the outbox: the server wrote it
    expect(await store.pendingCount()).toBe(0);

    // the server rewrites authorId to the student: unlocked, authorName kept
    await store.applyRemote([
      {
        ...pulled('routine', 'asg-1', routinePayload({ authorId: 'user-1' })),
        updatedAt: '2099-01-02T00:00:00.000Z#0000@coach:coach-1',
      },
    ]);
    const released = await repos.routines.getById('asg-1');
    expect(released?.readOnly).toBeUndefined();
    expect(released?.authorName).toBe('Lucía');
    expect((await repos.routines.update('asg-1', { name: 'Mía ahora' })).name).toBe('Mía ahora');
    await repos.routines.addDay('asg-1', { name: 'Nuevo' });
  });

  it('stores pulled comments with no echo; markRead is the only local write and queues one row', async () => {
    const { driver, repos, store } = await setup();
    const payload = {
      id: 'c1',
      workoutId: 'w1',
      authorId: COACH,
      authorName: 'Lucía',
      text: 'Bien',
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z',
    };
    await store.applyRemote([pulled('workoutComment', 'c1', payload)]);
    expect(await repos.comments.listByWorkout('w1')).toEqual([payload]);
    expect(await store.pendingCount()).toBe(0);

    await repos.comments.markRead('c1');
    const pending = await store.readPending(10, NOW.getTime());
    expect(pending.map((c) => [c.entity, c.id])).toEqual([['workoutComment', 'c1']]);
    expect(pending[0]?.payload).toEqual({ ...payload, readAt: NOW.toISOString() });
    expect(await driver.all('SELECT "entity","id" FROM sync_outbox')).toEqual([
      { entity: 'workoutComment', id: 'c1' },
    ]);

    // upsertFromSync (a repo path) does not echo either
    await store.markSent(pending);
    await repos.comments.upsertFromSync({ ...payload, id: 'c2' });
    expect(await store.pendingCount()).toBe(0);
  });
});
