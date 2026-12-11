import type { ID, Repositories, WorkoutComment } from './contracts';
import {
  duplicateAsMine,
  listNewPrograms,
  listWorkoutComments,
  workoutsWithUnreadComments,
} from './coachLocal';
import { createInMemoryRepositories } from './memory';
import { createSqliteRepositories } from './sqlite';
import { createSqlJsDriver } from './testing/sqlJsDriver';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const now = () => NOW;
const COACH = 'coach-1';

const BACKENDS: { name: string; make: () => Promise<Repositories> }[] = [
  { name: 'in-memory', make: async () => createInMemoryRepositories({ now }) },
  {
    name: 'sqlite',
    make: async () => createSqliteRepositories(await createSqlJsDriver(), { now }),
  },
];

/** Locks `routineIds` as the coach's programs. */
async function assignedByCoach(repos: Repositories, ...routineIds: ID[]): Promise<void> {
  const snapshot = await repos.backup.snapshot();
  await repos.backup.restore({
    ...snapshot,
    routines: snapshot.routines.map((r) =>
      routineIds.includes(r.id) ? { ...r, authorId: COACH, authorName: 'Lucía' } : r,
    ),
  });
}

async function program(repos: Repositories, name: string): Promise<ID> {
  const e = await repos.exercises.create({ name: `Ej ${name}`, muscleGroup: 'chest' });
  const routine = await repos.routines.create({ name });
  const day = await repos.routines.addDay(routine.id, { name: 'Día 1' });
  await repos.routines.addPlannedExercises(day.id, [{ exerciseId: e.id }]);
  return routine.id;
}

const comment = (over: Partial<WorkoutComment>): WorkoutComment => ({
  id: 'c1',
  workoutId: 'w1',
  authorId: COACH,
  authorName: 'Lucía',
  text: 'Bien',
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  ...over,
});

describe.each(BACKENDS)('coach helpers ($name)', ({ make }) => {
  it('duplicateAsMine copies a coach program as an editable routine of the student', async () => {
    const repos = await make();
    const id = await program(repos, 'Push Pull');
    await assignedByCoach(repos, id);
    const copy = await duplicateAsMine(repos, id);
    expect(copy.name).toBe('Push Pull (copia)');
    expect(copy.isActive).toBe(false);
    expect(copy.authorName).toBeUndefined();
    const detail = await repos.routines.getById(copy.id);
    expect(detail?.readOnly).toBeUndefined();
    expect(detail?.days).toHaveLength(1);
    expect(detail?.days[0]?.readOnly).toBeUndefined();
    // Editable: renaming works, and the original stays locked and untouched.
    await repos.routines.update(copy.id, { name: 'Mía' });
    expect((await repos.routines.getById(id))?.readOnly).toBe(true);
    expect((await repos.routines.getById(id))?.name).toBe('Push Pull');
  });

  it('listNewPrograms lists assigned, unstarted, not dismissed programs only', async () => {
    const repos = await make();
    const fresh = await program(repos, 'Nuevo');
    const dismissed = await program(repos, 'Descartado');
    const active = await program(repos, 'Activo');
    const archived = await program(repos, 'Archivado');
    const trained = await program(repos, 'Entrenado');
    const training = await program(repos, 'Entrenando');
    const mine = await program(repos, 'Mía');
    await assignedByCoach(repos, fresh, dismissed, active, archived, trained, training);
    await repos.routines.setActive(active);
    await repos.routines.update(archived, { archived: true });
    const e = await repos.exercises.create({ name: 'X', muscleGroup: 'back' });
    const done = await repos.workouts.create({
      kind: 'routine',
      routineId: trained,
      name: 'Día 1',
      exercises: [
        { exerciseId: e.id, plannedSets: 1, plannedReps: '10', plannedSetReps: ['10'], sets: [] },
      ],
    });
    await repos.workouts.update(done.id, { finishedAt: '2026-12-06T12:30:00.000Z' });
    await repos.workouts.create({
      kind: 'routine',
      routineId: training,
      name: 'Día 1',
      exercises: [
        { exerciseId: e.id, plannedSets: 1, plannedReps: '10', plannedSetReps: ['10'], sets: [] },
      ],
    });

    const list = await listNewPrograms(repos, { dismissedIds: [dismissed] });
    expect(list.map((r) => r.id).sort()).toEqual([fresh].sort());
    expect(mine).not.toBe(fresh);
    expect((await listNewPrograms(repos)).map((r) => r.id).sort()).toEqual(
      [fresh, dismissed].sort(),
    );
    // Starting it (activating) takes it off the card; the one it replaced as active is new again.
    await repos.routines.setActive(fresh);
    expect((await listNewPrograms(repos)).map((r) => r.id).sort()).toEqual(
      [dismissed, active].sort(),
    );
  });

  it('lists a workout comments with an unread flag, and finds the workouts with unread ones', async () => {
    const repos = await make();
    await repos.comments.upsertFromSync(comment({}));
    await repos.comments.upsertFromSync(
      comment({
        id: 'c2',
        createdAt: '2026-12-05T11:00:00.000Z',
        readAt: '2026-12-05T12:00:00.000Z',
      }),
    );
    await repos.comments.upsertFromSync(
      comment({ id: 'c3', workoutId: 'w2', readAt: '2026-12-05T12:00:00.000Z' }),
    );
    await repos.comments.upsertFromSync(
      comment({ id: 'c4', workoutId: 'w3', deletedAt: '2026-12-06T00:00:00.000Z' }),
    );

    expect((await listWorkoutComments(repos, 'w1')).map((c) => [c.id, c.unread])).toEqual([
      ['c1', true],
      ['c2', false],
    ]);
    expect(await listWorkoutComments(repos, 'none')).toEqual([]);
    expect([...(await workoutsWithUnreadComments(repos, ['w1', 'w2', 'w3', 'w4']))]).toEqual([
      'w1',
    ]);
    await repos.comments.markRead('c1');
    expect((await workoutsWithUnreadComments(repos, ['w1', 'w2'])).size).toBe(0);
    expect((await listWorkoutComments(repos, 'w1')).every((c) => !c.unread)).toBe(true);
  });
});
