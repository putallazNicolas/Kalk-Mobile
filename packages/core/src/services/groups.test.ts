import {
  ValidationError,
  type DataSnapshot,
  type ExportPayload,
  type PlanChangeItem,
  type Repositories,
} from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createDomainServices } from './index';

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ seed: false, now })],
  [
    'sqlite',
    async (now) => createSqliteRepositories(await createSqlJsDriver(), { seed: false, now }),
  ],
];

const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe.each(BACKENDS)('supersets and circuits on %s', (_name, build) => {
  async function setup() {
    let tick = 0;
    const base = new Date(2026, 10, 20, 10, 0).getTime();
    const now = () => new Date(base + 60_000 * tick++);
    const repos = await build(now);
    const services = createDomainServices(repos, { now });
    const exercise = async (name: string) =>
      (await repos.exercises.create({ name, muscleGroup: 'chest' })).id;
    return { repos, services, exercise };
  }
  type Ctx = Awaited<ReturnType<typeof setup>>;

  /**
   * Routine "Rutina", day "Día A": P1 Press banca, P2 Búlgaras, P3 Remo, P4 Curl, P5 Plancha
   * (3 sets each); P1+P2 grouped (1:00 · 3:00).
   */
  async function fixture(ctx: Ctx, options: { grouped?: number } = {}) {
    const { repos } = ctx;
    const names = ['Press banca', 'Búlgaras', 'Remo', 'Curl', 'Dominadas'];
    const exerciseIds = [];
    for (const name of names) exerciseIds.push(await ctx.exercise(name));
    const routine = await repos.routines.create({ name: 'Rutina' });
    const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
    const planned = await repos.routines.addPlannedExercises(
      day.id,
      exerciseIds.map((exerciseId) => ({
        exerciseId,
        plannedSets: [{ reps: '10' }, { reps: '10' }, { reps: '10' }],
      })),
    );
    const p = planned.map((x) => x.id);
    const grouped = options.grouped ?? 2;
    const group =
      grouped >= 2 ? await repos.routines.createPlannedGroup(day.id, p.slice(0, grouped)) : null;
    await repos.routines.setActive(routine.id);
    return { routine, day, p, group, exerciseIds, names };
  }
  type Fx = Awaited<ReturnType<typeof fixture>>;

  async function start(ctx: Ctx, fx: Fx) {
    return ctx.services.startWorkoutFromDay(fx.day.id);
  }
  const weOf = (workout: { exercises: { id: string; plannedExerciseId?: string }[] }, p: string) =>
    workout.exercises.find((e) => e.plannedExerciseId === p)!.id;
  const itemsOf = async (ctx: Ctx, workoutId: string): Promise<PlanChangeItem[]> =>
    (await ctx.services.getPlanChanges(workoutId)).items;
  const dayOf = async (ctx: Ctx, fx: Fx) => (await ctx.repos.routines.getDay(fx.day.id))!;

  describe('startWorkoutFromDay', () => {
    it('copies the day groups into workout groups and records planGroupsSnapshot', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      await ctx.repos.routines.updatePlannedGroup(fx.group!.id, {
        restBetweenExercisesSeconds: 30,
        restBetweenRoundsSeconds: 120,
      });
      const w = await start(ctx, fx);
      expect(w.groups).toHaveLength(1);
      expect(w.groups[0]).toMatchObject({
        plannedGroupId: fx.group!.id,
        workoutId: w.id,
        restBetweenExercisesSeconds: 30,
        restBetweenRoundsSeconds: 120,
      });
      expect(w.exercises.map((e) => e.groupId)).toEqual([
        w.groups[0]!.id,
        w.groups[0]!.id,
        undefined,
        undefined,
        undefined,
      ]);
      expect(w.planGroupsSnapshot).toEqual([
        {
          plannedGroupId: fx.group!.id,
          memberIds: [fx.p[0], fx.p[1]],
          restBetweenExercisesSeconds: 30,
          restBetweenRoundsSeconds: 120,
        },
      ]);
      // later edits of the day do not touch the workout
      await ctx.repos.routines.deletePlannedGroup(fx.group!.id);
      expect((await ctx.repos.workouts.getById(w.id))!.groups).toHaveLength(1);
    });

    it('a day without groups records an empty snapshot; a free workout has none', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx, { grouped: 0 });
      const w = await start(ctx, fx);
      expect(w.groups).toEqual([]);
      expect(w.planGroupsSnapshot).toEqual([]);
      expect(w.exercises.every((e) => e.groupId === undefined)).toBe(true);
      await ctx.services.finishWorkout(w.id);
      const free = await ctx.services.startFreeWorkout();
      expect(free.planGroupsSnapshot).toBeUndefined();
      expect(free.groups).toEqual([]);
    });

    it('copies a circuit of 4 and two groups in day order', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx, { grouped: 0 });
      const g1 = await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(0, 2));
      const g2 = await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(2, 5));
      const w = await start(ctx, fx);
      expect(w.groups.map((g) => g.plannedGroupId)).toEqual([g1.id, g2.id]);
      expect(w.planGroupsSnapshot?.map((g) => g.memberIds.length)).toEqual([2, 3]);
    });
  });

  describe('getWorkoutSummary', () => {
    it('reports groups (letter, kind, rounds done, members) and per-exercise labels', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx, { grouped: 0 });
      await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(0, 2));
      await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(2, 5));
      const w = await start(ctx, fx);
      const [a1, a2, b1, b2, b3] = w.exercises;
      // A1: 3 sets done, A2: 2 sets done; B members: 1, 0, 2
      for (const [we, done] of [
        [a1, 3],
        [a2, 2],
        [b1, 1],
        [b3, 2],
      ] as const) {
        for (const set of we!.sets.slice(0, done)) {
          await ctx.services.completeSet(set.id, { weightKg: 50, reps: 10 });
        }
      }
      await ctx.services.finishWorkout(w.id);
      const summary = await ctx.services.getWorkoutSummary(w.id);
      expect(summary.groups).toEqual([
        {
          groupId: w.groups[0]!.id,
          letter: 'A',
          kind: 'superset',
          roundsDone: 3,
          workoutExerciseIds: [a1!.id, a2!.id],
        },
        {
          groupId: w.groups[1]!.id,
          letter: 'B',
          kind: 'circuit',
          roundsDone: 2,
          workoutExerciseIds: [b1!.id, b2!.id, b3!.id],
        },
      ]);
      expect(summary.exercises.map((e) => [e.groupId, e.groupLabel])).toEqual([
        [w.groups[0]!.id, 'A1'],
        [w.groups[0]!.id, 'A2'],
        [w.groups[1]!.id, 'B1'],
        [w.groups[1]!.id, 'B2'],
        [w.groups[1]!.id, 'B3'],
      ]);
      expect('groups' in summary.workout).toBe(false);
    });

    it('ungrouped exercises carry no group fields and records stay per exercise', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const train = async (kg: number) => {
        const w = await start(ctx, fx);
        for (const we of w.exercises.slice(0, 3)) {
          for (const set of we.sets) {
            await ctx.services.completeSet(set.id, { weightKg: kg, reps: 10 });
          }
        }
        await ctx.services.finishWorkout(w.id);
        return w.id;
      };
      await train(50);
      const second = await train(60);
      const summary = await ctx.services.getWorkoutSummary(second);
      const last = summary.exercises[4]!;
      expect('groupId' in last).toBe(false);
      expect('groupLabel' in last).toBe(false);
      // the grouped members and the ungrouped Remo each get their own weight record
      expect(new Set(summary.personalRecords.map((r) => r.exerciseId))).toEqual(
        new Set(fx.exerciseIds.slice(0, 3)),
      );
      expect(summary.groups).toHaveLength(1);
    });

    it('a workout without groups has an empty groups list', async () => {
      const ctx = await setup();
      const w = await ctx.services.startFreeWorkout();
      await ctx.services.finishWorkout(w.id);
      expect((await ctx.services.getWorkoutSummary(w.id)).groups).toEqual([]);
    });
  });

  describe('plan changes', () => {
    it('no group changes: nothing to ask', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      expect((await ctx.services.getPlanChanges(w.id)).status).toBe('none');
    });

    it('a group built in the gym is offered as groupAdded and applied to the day', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      const created = await ctx.repos.workouts.createWorkoutGroup(
        w.id,
        [weOf(w, fx.p[2]!), weOf(w, fx.p[3]!)],
        { restBetweenExercisesSeconds: 30, restBetweenRoundsSeconds: 150 },
      );
      expect(created.plannedGroupId).toBeUndefined();
      const changes = await ctx.services.getPlanChanges(w.id);
      expect(changes.status).toBe('changed');
      expect(changes.items).toEqual([
        {
          kind: 'groupAdded',
          exerciseNames: ['Remo', 'Curl'],
          restBetweenExercisesSeconds: 30,
          restBetweenRoundsSeconds: 150,
        },
      ]);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups).toHaveLength(2);
      const added = day.groups.find((g) => g.id !== fx.group!.id)!;
      expect(added).toMatchObject({
        restBetweenExercisesSeconds: 30,
        restBetweenRoundsSeconds: 150,
      });
      expect(day.exercises.filter((e) => e.groupId === added.id).map((e) => e.id)).toEqual([
        fx.p[2],
        fx.p[3],
      ]);
      expect(day.exercises.filter((e) => e.groupId === fx.group!.id)).toHaveLength(2);
      expect((await ctx.services.getPlanChanges(w.id)).status).toBe('decided');
    });

    it('a group with an exercise added in the gym brings that exercise to the day', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const extra = await ctx.exercise('Face pull');
      const w = await start(ctx, fx);
      const withExtra = await ctx.services.addExercisesToWorkout(w.id, [extra]);
      const addedId = withExtra.exercises.find((e) => e.exerciseId === extra)!.id;
      await ctx.repos.workouts.createWorkoutGroup(w.id, [weOf(w, fx.p[4]!), addedId]);
      const items = await itemsOf(ctx, w.id);
      expect(items.map((i) => i.kind)).toEqual(['added', 'groupAdded']);
      expect(items.find((i) => i.kind === 'groupAdded')).toMatchObject({
        exerciseNames: ['Dominadas', 'Face pull'],
      });
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.exercises).toHaveLength(6);
      const added = day.groups.find((g) => g.id !== fx.group!.id)!;
      expect(day.exercises.filter((e) => e.groupId === added.id).map((e) => e.exerciseId)).toEqual([
        fx.exerciseIds[4],
        extra,
      ]);
    });

    it('ungrouping in the gym is groupRemoved; applying ungroups the day but keeps its exercises', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.deleteWorkoutGroup(w.groups[0]!.id);
      expect(await itemsOf(ctx, w.id)).toEqual([
        { kind: 'groupRemoved', plannedGroupId: fx.group!.id, letter: 'A', size: 2 },
      ]);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups).toEqual([]);
      expect(day.exercises.map((e) => e.id)).toEqual(fx.p);
      expect(day.exercises.every((e) => e.groupId === undefined)).toBe(true);
    });

    it('dissolving a group by taking a member out of a pair counts as removed', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.removeFromWorkoutGroup(weOf(w, fx.p[1]!));
      expect((await itemsOf(ctx, w.id)).map((i) => i.kind)).toEqual(['groupRemoved']);
    });

    it('changed rests are groupRestsChanged and update the same planned group', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.updateWorkoutGroup(w.groups[0]!.id, {
        restBetweenExercisesSeconds: 30,
      });
      expect(await itemsOf(ctx, w.id)).toEqual([
        {
          kind: 'groupRestsChanged',
          plannedGroupId: fx.group!.id,
          letter: 'A',
          size: 2,
          from: { restBetweenExercisesSeconds: 60, restBetweenRoundsSeconds: 180 },
          to: { restBetweenExercisesSeconds: 30, restBetweenRoundsSeconds: 180 },
        },
      ]);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups).toHaveLength(1);
      expect(day.groups[0]).toMatchObject({
        id: fx.group!.id,
        restBetweenExercisesSeconds: 30,
        restBetweenRoundsSeconds: 180,
      });
    });

    it('members added to and taken out of a group are groupMembersChanged', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx, { grouped: 3 });
      const w = await start(ctx, fx);
      // take Remo out and put Curl in
      await ctx.repos.workouts.removeFromWorkoutGroup(weOf(w, fx.p[2]!));
      await ctx.repos.workouts.addToWorkoutGroup(w.groups[0]!.id, [weOf(w, fx.p[3]!)]);
      const items = await itemsOf(ctx, w.id);
      expect(items.find((i) => i.kind === 'groupMembersChanged')).toEqual({
        kind: 'groupMembersChanged',
        plannedGroupId: fx.group!.id,
        letter: 'A',
        added: ['Curl'],
        removed: ['Remo'],
      });
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups.map((g) => g.id)).toEqual([fx.group!.id]);
      const members = day.exercises.filter((e) => e.groupId === fx.group!.id).map((e) => e.id);
      expect(members.sort()).toEqual([fx.p[0], fx.p[1], fx.p[3]].sort());
      // groups stay contiguous after the final reorder
      const at = day.exercises.map((e) => e.groupId === fx.group!.id);
      expect(at.join()).toMatch(/^(false,)*(true,){2}true(,false)*$/);
    });

    it('a member removed with all its sets leaves the group and the day, the group stays', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx, { grouped: 3 });
      const w = await start(ctx, fx);
      const first = w.exercises[0]!;
      for (const set of first.sets) await ctx.repos.workouts.removeSet(set.id);
      const items = await itemsOf(ctx, w.id);
      expect(items.map((i) => i.kind)).toEqual(['removed', 'groupMembersChanged']);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.exercises.map((e) => e.id)).toEqual(fx.p.slice(1));
      expect(day.groups.map((g) => g.id)).toEqual([fx.group!.id]);
      expect(day.exercises.filter((e) => e.groupId === fx.group!.id)).toHaveLength(2);
    });

    it('removing one exercise of a pair from the workout dissolves the group in the day too', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.removeWorkoutExercise(weOf(w, fx.p[1]!));
      expect((await itemsOf(ctx, w.id)).map((i) => i.kind)).toEqual(['removed', 'groupRemoved']);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups).toEqual([]);
      expect(day.exercises.map((e) => e.id)).toEqual([fx.p[0], ...fx.p.slice(2)]);
    });

    it('a new group replacing the old one is groupRemoved plus groupAdded', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const extra = await ctx.exercise('Face pull');
      const w = await start(ctx, fx);
      await ctx.repos.workouts.removeWorkoutExercise(weOf(w, fx.p[1]!)); // dissolves the pair
      const withExtra = await ctx.services.addExercisesToWorkout(w.id, [extra], { afterOrder: 0 });
      const newWe = withExtra.exercises.find((e) => e.exerciseId === extra)!.id;
      await ctx.repos.workouts.createWorkoutGroup(w.id, [weOf(w, fx.p[0]!), newWe]);
      expect((await itemsOf(ctx, w.id)).map((i) => i.kind)).toEqual([
        'added',
        'removed',
        'groupAdded',
        'groupRemoved',
      ]);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups).toHaveLength(1);
      expect(day.groups[0]!.id).not.toBe(fx.group!.id);
      const members = day.exercises
        .filter((e) => e.groupId === day.groups[0]!.id)
        .map((e) => e.exerciseId);
      expect(members).toEqual([fx.exerciseIds[0], extra]);
    });

    it('a pair whose member is replaced keeps its group id', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const extra = await ctx.exercise('Face pull');
      const w = await start(ctx, fx);
      const withExtra = await ctx.services.addExercisesToWorkout(w.id, [extra], { afterOrder: 1 });
      const newWe = withExtra.exercises.find((e) => e.exerciseId === extra)!.id;
      await ctx.repos.workouts.addToWorkoutGroup(w.groups[0]!.id, [newWe]);
      const second = (await ctx.repos.workouts.getById(w.id))!.exercises.find(
        (e) => e.plannedExerciseId === fx.p[1],
      )!;
      for (const set of second.sets) await ctx.repos.workouts.removeSet(set.id);
      await ctx.services.applyPlanChanges(w.id);
      const day = await dayOf(ctx, fx);
      expect(day.groups.map((g) => g.id)).toEqual([fx.group!.id]);
      expect(
        day.exercises.filter((e) => e.groupId === fx.group!.id).map((e) => e.exerciseId),
      ).toEqual([fx.exerciseIds[0], extra]);
    });

    it('keeping the plan changes nothing in the day', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.deleteWorkoutGroup(w.groups[0]!.id);
      await ctx.services.keepPlan(w.id);
      expect((await dayOf(ctx, fx)).groups.map((g) => g.id)).toEqual([fx.group!.id]);
    });

    it('if the day groups were edited during the workout, the card says the routine changed', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      await ctx.repos.workouts.deleteWorkoutGroup(w.groups[0]!.id);
      await ctx.repos.routines.updatePlannedGroup(fx.group!.id, {
        restBetweenRoundsSeconds: 240,
      });
      expect((await ctx.services.getPlanChanges(w.id)).status).toBe('routineChanged');
      await expect(ctx.services.applyPlanChanges(w.id)).rejects.toBeInstanceOf(ValidationError);
    });

    it('a workout started before v5 (no planGroupsSnapshot) reports no group changes', async () => {
      const ctx = await setup();
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      const snapshot = await ctx.repos.backup.snapshot();
      for (const workout of snapshot.workouts) delete workout.planGroupsSnapshot;
      await ctx.repos.backup.restore(snapshot);
      await ctx.repos.workouts.updateWorkoutGroup(w.groups[0]!.id, {
        restBetweenExercisesSeconds: 0,
      });
      await ctx.repos.workouts.createWorkoutGroup(w.id, [weOf(w, fx.p[2]!), weOf(w, fx.p[3]!)]);
      expect(await ctx.services.getPlanChanges(w.id)).toEqual({
        status: 'none',
        dayName: 'Día A',
        items: [],
      });
      // exercise changes are still reported as before
      const first = (await ctx.repos.workouts.getById(w.id))!.exercises.at(-1)!;
      await ctx.repos.workouts.removeSet(first.sets[0]!.id);
      expect((await itemsOf(ctx, w.id)).map((i) => i.kind)).toEqual(['setsChanged']);
    });
  });

  describe('export and import', () => {
    async function fullFixture(ctx: Ctx) {
      const fx = await fixture(ctx);
      const w = await start(ctx, fx);
      for (const we of w.exercises.slice(0, 2)) {
        for (const set of we.sets)
          await ctx.services.completeSet(set.id, { weightKg: 40, reps: 8 });
      }
      await ctx.services.finishWorkout(w.id);
      // a second group built and then ungrouped (tombstones in both places)
      const gone = await ctx.repos.routines.createPlannedGroup(fx.day.id, [fx.p[3]!, fx.p[4]!]);
      await ctx.repos.routines.deletePlannedGroup(gone.id);
      const w2 = await start(ctx, fx);
      await ctx.repos.workouts.deleteWorkoutGroup(w2.groups[0]!.id);
      await ctx.services.finishWorkout(w2.id);
      return { fx, w, w2, gone };
    }

    it('exports v6 with groups, tombstones, groupId and planGroupsSnapshot', async () => {
      const ctx = await setup();
      const { fx, w, w2, gone } = await fullFixture(ctx);
      const payload = await ctx.services.exportAllData();
      expect(payload.version).toBe(7);
      expect(payload.data.plannedGroups.map((g) => g.id).sort()).toEqual(
        [fx.group!.id, gone.id].sort(),
      );
      expect(payload.data.plannedGroups.find((g) => g.id === gone.id)?.deletedAt).toBeDefined();
      expect(payload.data.workoutGroups.map((g) => g.workoutId).sort()).toEqual(
        [w.id, w2.id].sort(),
      );
      expect(
        payload.data.workoutGroups.find((g) => g.workoutId === w2.id)?.deletedAt,
      ).toBeDefined();
      expect(payload.data.plannedExercises.filter((p) => p.groupId === fx.group!.id)).toHaveLength(
        2,
      );
      expect(
        payload.data.workouts.find((x) => x.id === w.id)?.planGroupsSnapshot?.[0]?.memberIds,
      ).toEqual([fx.p[0], fx.p[1]]);
    });

    it('round-trips groups through JSON into another backend', async () => {
      const ctx = await setup();
      const { fx, w } = await fullFixture(ctx);
      const file = viaJson(await ctx.services.exportAllData());
      for (const [, otherBuild] of BACKENDS) {
        const target = await otherBuild(() => new Date(2026, 10, 25));
        const result = await createDomainServices(target).importAllData(file);
        expect(result.skipped).toBeUndefined();
        const a = await ctx.repos.backup.snapshot();
        const b = await target.backup.snapshot();
        const byId = <T extends { id: string }>(rows: T[]) =>
          [...rows].sort((x, y) => x.id.localeCompare(y.id));
        expect(byId(b.plannedGroups)).toEqual(byId(a.plannedGroups));
        expect(byId(b.workoutGroups)).toEqual(byId(a.workoutGroups));
        expect(byId(b.plannedExercises)).toEqual(byId(a.plannedExercises));
        expect(byId(b.workoutExercises)).toEqual(byId(a.workoutExercises));
        expect(byId(b.workouts)).toEqual(byId(a.workouts));
        const day = (await target.routines.getDay(fx.day.id))!;
        expect(day.groups.map((g) => g.id)).toEqual([fx.group!.id]);
        const restored = (await target.workouts.getById(w.id))!;
        expect(restored.groups).toHaveLength(1);
        expect(restored.exercises.map((e) => e.groupId)).toEqual(
          (await ctx.repos.workouts.getById(w.id))!.exercises.map((e) => e.groupId),
        );
        expect(restored.planGroupsSnapshot).toEqual(w.planGroupsSnapshot);
      }
    });

    it('leaves out the groups of soft-deleted workouts and of deleted days', async () => {
      const ctx = await setup();
      const { fx, w } = await fullFixture(ctx);
      await ctx.repos.workouts.softDelete(w.id);
      const second = await ctx.repos.routines.addDay(fx.routine.id, { name: 'Otro' });
      const [x, y] = await ctx.repos.routines.addPlannedExercises(second.id, [
        { exerciseId: fx.exerciseIds[0]! },
        { exerciseId: fx.exerciseIds[1]! },
      ]);
      await ctx.repos.routines.createPlannedGroup(second.id, [x!.id, y!.id]);
      await ctx.repos.routines.deleteDay(second.id);
      const payload = await ctx.services.exportAllData();
      expect(payload.data.workoutGroups.every((g) => g.workoutId !== w.id)).toBe(true);
      expect(payload.data.plannedGroups.every((g) => g.dayId === fx.day.id)).toBe(true);
      // and the payload imports cleanly
      const target = await ctx.repos.backup.snapshot();
      expect(target.plannedGroups.length).toBeGreaterThan(payload.data.plannedGroups.length);
      const result = await ctx.services.importAllData(viaJson(payload));
      expect(result.skipped).toBeUndefined();
    });

    it('imports files of v1 to v4 without groups', async () => {
      const ctx = await setup();
      await fixture(ctx, { grouped: 0 });
      const payload = viaJson(await ctx.services.exportAllData()) as ExportPayload;
      const data = payload.data as Partial<DataSnapshot>;
      delete data.plannedGroups;
      delete data.workoutGroups;
      for (const p of data.plannedExercises ?? []) delete p.groupId;
      const old = { ...payload, version: 4, data };
      const target = await build(() => new Date(2026, 10, 25));
      const result = await createDomainServices(target).importAllData(old);
      expect(result.skipped).toBeUndefined();
      expect((await target.backup.snapshot()).plannedGroups).toEqual([]);
      expect((await target.routines.list())[0]?.name).toBe('Rutina');
    });

    describe('invalid groups are ungrouped and reported, never an abort', () => {
      async function payloadWithGroups(ctx: Ctx) {
        const fx = await fixture(ctx, { grouped: 0 });
        await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(0, 2));
        await ctx.repos.routines.createPlannedGroup(fx.day.id, fx.p.slice(2, 4));
        const w = await start(ctx, fx);
        await ctx.services.finishWorkout(w.id);
        return { fx, w, file: viaJson(await ctx.services.exportAllData()) };
      }
      const importInto = async (file: ExportPayload) => {
        const target = await build(() => new Date(2026, 10, 25));
        const result = await createDomainServices(target).importAllData(viaJson(file));
        return { target, result, snapshot: await target.backup.snapshot() };
      };

      it('a planned group with fewer than 2 members', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        const lone = file.data.plannedExercises.find((p) => p.id === fx.p[1])!;
        delete lone.groupId;
        const { result, snapshot } = await importInto(file);
        expect(result.skipped).toHaveLength(1);
        expect(result.skipped?.[0]).toMatch(/plannedGroups\[\d\].*fewer than 2/);
        expect(snapshot.plannedGroups).toHaveLength(1);
        expect(snapshot.plannedExercises.find((p) => p.id === fx.p[0])?.groupId).toBeUndefined();
        expect(snapshot.plannedExercises.find((p) => p.id === fx.p[2])?.groupId).toBeDefined();
      });

      it('members from another day', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        const other = await ctx.repos.routines.addDay(fx.routine.id, { name: 'Otro' });
        const [moved] = await ctx.repos.routines.addPlannedExercises(other.id, [
          { exerciseId: fx.exerciseIds[4]! },
        ]);
        const file2 = viaJson(await ctx.services.exportAllData());
        const groupId = file.data.plannedExercises.find((p) => p.id === fx.p[0])!.groupId!;
        file2.data.plannedExercises.find((p) => p.id === moved!.id)!.groupId = groupId;
        const { result, snapshot } = await importInto(file2);
        expect(result.skipped?.some((m) => /another day or workout/.test(m))).toBe(true);
        expect(snapshot.plannedExercises.find((p) => p.id === moved!.id)?.groupId).toBeUndefined();
        expect(snapshot.plannedExercises.find((p) => p.id === fx.p[0])?.groupId).toBeUndefined();
        expect(snapshot.plannedGroups).toHaveLength(1);
      });

      it('non contiguous members', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        // order: p0 p1 p2 p3 p4 -> p0 p4 p1 p2 p3: group {p0,p1} is split by p4
        const byId = (id: string) => file.data.plannedExercises.find((p) => p.id === id)!;
        byId(fx.p[4]!).order = 1;
        byId(fx.p[1]!).order = 2;
        byId(fx.p[2]!).order = 3;
        byId(fx.p[3]!).order = 4;
        const { result, snapshot } = await importInto(file);
        expect(result.skipped?.some((m) => /not contiguous/.test(m))).toBe(true);
        const grouped = snapshot.plannedExercises.filter((p) => p.groupId !== undefined);
        expect(grouped.map((p) => p.id).sort()).toEqual([fx.p[2], fx.p[3]].sort());
      });

      it('too many members', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        const groupId = file.data.plannedExercises.find((p) => p.id === fx.p[0])!.groupId!;
        // 7 exercises in one group: add two more of day A
        for (let i = 0; i < 3; i++) {
          file.data.plannedExercises.push({
            ...file.data.plannedExercises[4]!,
            id: `extra-${i}`,
            order: 5 + i,
            groupId,
          });
        }
        // p1 and p0 are first; make everything contiguous so only the size is wrong
        file.data.plannedExercises.find((p) => p.id === fx.p[2])!.groupId = groupId;
        file.data.plannedExercises.find((p) => p.id === fx.p[3])!.groupId = groupId;
        file.data.plannedExercises.find((p) => p.id === fx.p[4])!.groupId = groupId;
        const { result } = await importInto(file);
        expect(result.skipped?.some((m) => /more than 6/.test(m))).toBe(true);
      });

      it('a member that points to a missing group', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        file.data.plannedExercises.find((p) => p.id === fx.p[4])!.groupId = 'ghost';
        const { result, snapshot } = await importInto(file);
        expect(result.skipped).toHaveLength(1);
        expect(result.skipped?.[0]).toMatch(/group does not exist/);
        expect(snapshot.plannedExercises.find((p) => p.id === fx.p[4])?.groupId).toBeUndefined();
        expect(snapshot.plannedGroups).toHaveLength(2);
      });

      it('a group with bad rests is dropped and its members ungrouped', async () => {
        const ctx = await setup();
        const { file } = await payloadWithGroups(ctx);
        file.data.plannedGroups[0]!.restBetweenRoundsSeconds = 7;
        const { result, snapshot } = await importInto(file);
        expect(result.skipped?.some((m) => /restBetweenRoundsSeconds/.test(m))).toBe(true);
        expect(snapshot.plannedGroups).toHaveLength(1);
        expect(snapshot.plannedExercises.filter((p) => p.groupId !== undefined)).toHaveLength(2);
      });

      it('a group of a day that does not exist', async () => {
        const ctx = await setup();
        const { file } = await payloadWithGroups(ctx);
        file.data.plannedGroups[0]!.dayId = 'ghost-day';
        const { result, snapshot } = await importInto(file);
        expect(result.skipped?.some((m) => /day does not exist/.test(m))).toBe(true);
        expect(snapshot.plannedGroups).toHaveLength(1);
      });

      it('a workout group with a single member, or a member of another workout', async () => {
        const ctx = await setup();
        const { w, file } = await payloadWithGroups(ctx);
        const members = file.data.workoutExercises.filter((e) => e.workoutId === w.id);
        const first = members.find((e) => e.groupId !== undefined)!;
        const second = members.find((e) => e.groupId === first.groupId && e.id !== first.id)!;
        delete second.groupId;
        const { result, snapshot } = await importInto(file);
        expect(result.skipped?.some((m) => /workoutGroups\[\d\].*fewer than 2/.test(m))).toBe(true);
        expect(snapshot.workoutExercises.find((e) => e.id === first.id)?.groupId).toBeUndefined();
        expect(snapshot.workoutGroups).toHaveLength(1);
      });

      it('tombstones are kept, and nothing may point at them', async () => {
        const ctx = await setup();
        const { fx, file } = await payloadWithGroups(ctx);
        const groupId = file.data.plannedExercises.find((p) => p.id === fx.p[0])!.groupId!;
        file.data.plannedGroups.find((g) => g.id === groupId)!.deletedAt =
          '2026-11-20T10:00:00.000Z';
        const { result, snapshot } = await importInto(file);
        expect(result.skipped).toBeUndefined();
        expect(snapshot.plannedGroups).toHaveLength(2);
        expect(snapshot.plannedExercises.find((p) => p.id === fx.p[0])?.groupId).toBeUndefined();
      });

      it('a malformed planGroupsSnapshot is rejected like any other malformed field', async () => {
        const ctx = await setup();
        const { w, file } = await payloadWithGroups(ctx);
        const workout = file.data.workouts.find((x) => x.id === w.id)!;
        (workout as { planGroupsSnapshot?: unknown }).planGroupsSnapshot = [{ plannedGroupId: 1 }];
        const target = await build(() => new Date());
        await expect(createDomainServices(target).importAllData(file)).rejects.toBeInstanceOf(
          ValidationError,
        );
      });
    });
  });
});
