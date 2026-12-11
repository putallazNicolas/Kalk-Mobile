import {
  LOCAL_USER_ID,
  NotFoundError,
  type ID,
  type NewPlannedExerciseInput,
  type PlannedExercise,
  type PlannedGroup,
  type Routine,
  type RoutineDay,
  type RoutineDayDetail,
  type RoutineDetail,
  type RoutineWeek,
  type RoutineRepo,
} from '../contracts';
import {
  assertReorderKeepsGroups,
  assertRoutineWritable,
  isWrittenByCoach,
  withReadOnly,
  assertRoutineName,
  assertSameIds,
  buildPlannedFields,
  compact,
  copyName,
  createGroupOps,
  patchPlannedExercise,
  resolveGroups,
} from '../rules';
import { newId } from '../utils';
import type { SqliteContext } from './context';
import { inTransaction } from './driver';
import {
  EXERCISES,
  PLANNED_EXERCISES,
  PLANNED_GROUPS,
  ROUTINES,
  ROUTINE_DAYS,
  ROUTINE_WEEKS,
  fromRow,
  insertRow,
  selectAll,
  selectById,
  updateRow,
} from './tables';

export function createRoutineRepo({ db, now }: SqliteContext): RoutineRepo {
  const getRoutine = async (id: ID): Promise<Routine> => {
    const found = await selectById(db, ROUTINES, id);
    if (!found) throw new NotFoundError('Routine', id);
    return found;
  };
  const getDayRow = async (id: ID): Promise<RoutineDay> => {
    const found = await selectById(db, ROUTINE_DAYS, id);
    if (!found) throw new NotFoundError('RoutineDay', id);
    return found;
  };
  const getPlanned = async (id: ID): Promise<PlannedExercise> => {
    const found = await selectById(db, PLANNED_EXERCISES, id);
    if (!found) throw new NotFoundError('PlannedExercise', id);
    return found;
  };

  const weeksOf = (routineId: ID) =>
    selectAll(db, ROUTINE_WEEKS, '"routineId" = ?', [routineId], '"order", rowid');

  /** The routine's first week, created if a routine somehow has none (V2: one week per routine). */
  const firstWeek = async (routineId: ID): Promise<RoutineWeek> => {
    const [found] = await weeksOf(routineId);
    if (found) return found;
    const week: RoutineWeek = { id: newId(), routineId, order: 0 };
    await insertRow(db, ROUTINE_WEEKS, week);
    return week;
  };

  const touch = async (routineId: ID): Promise<void> => {
    await db.run('UPDATE routines SET "updatedAt" = ? WHERE "id" = ?', [now(), routineId]);
  };

  const daysOf = (routineId: ID) =>
    selectAll(db, ROUTINE_DAYS, '"routineId" = ?', [routineId], '"order", rowid');
  const plannedOf = (dayId: ID) =>
    selectAll(db, PLANNED_EXERCISES, '"dayId" = ?', [dayId], '"order", rowid');

  const groupsOf = (dayId: ID) => selectAll(db, PLANNED_GROUPS, '"dayId" = ?', [dayId]);

  // V3 (docs/V3-PLAN.md §11): every write on a program a coach wrote throws ReadOnlyByCoachError.
  // A day, planned exercise or group whose parent is missing (a pull can bring children first) has
  // nothing to check.
  const assertDayWritable = async (day: RoutineDay): Promise<void> => {
    const routine = await selectById(db, ROUTINES, day.routineId);
    if (routine) assertRoutineWritable(routine);
  };
  const assertPlannedWritable = async (planned: PlannedExercise): Promise<void> => {
    const day = await selectById(db, ROUTINE_DAYS, planned.dayId);
    if (day) await assertDayWritable(day);
  };
  const assertGroupIdWritable = async (groupId: ID): Promise<void> => {
    const group = await selectById(db, PLANNED_GROUPS, groupId);
    const day = group ? await selectById(db, ROUTINE_DAYS, group.dayId) : null;
    if (day) await assertDayWritable(day);
  };

  /** The day's exercises and live groups as they are read (see `resolveGroups`). */
  const resolved = async (dayId: ID) =>
    resolveGroups(await plannedOf(dayId), await groupsOf(dayId));

  const dayDetail = async (day: RoutineDay, readOnly = false): Promise<RoutineDayDetail> => {
    const view = await resolved(day.id);
    return {
      ...day,
      ...(readOnly ? { readOnly: true } : {}),
      exercises: view.items,
      groups: view.groups,
    };
  };

  /** Leaves a tombstone on the live groups of days (V2 sync); the rows around them go. */
  const tombstoneGroups = async (where: string, params: string[]): Promise<void> => {
    const at = now();
    await db.run(
      `UPDATE planned_groups SET "updatedAt" = ?, "deletedAt" = ? WHERE "deletedAt" IS NULL AND ${where}`,
      [at, at, ...params],
    );
  };

  const groupOps = createGroupOps<PlannedExercise, PlannedGroup>(
    {
      assertParent: async (dayId) => {
        await getDayRow(dayId);
      },
      getItem: getPlanned,
      parentOfItem: (p) => p.dayId,
      getGroup: async (id) => {
        const found = await selectById(db, PLANNED_GROUPS, id);
        if (!found) throw new NotFoundError('PlannedGroup', id);
        return found;
      },
      parentOfGroup: (g) => g.dayId,
      itemsOf: plannedOf,
      groupsOf,
      newGroup: (dayId, rests, at) => ({
        id: newId(),
        dayId,
        ...rests,
        createdAt: at,
        updatedAt: at,
      }),
      insertGroup: (g) => insertRow(db, PLANNED_GROUPS, g),
      saveGroup: (g) => updateRow(db, PLANNED_GROUPS, g),
      writeLayout: async (_dayId, layout) => {
        for (const [order, entry] of layout.entries()) {
          await db.run('UPDATE planned_exercises SET "order" = ?, "groupId" = ? WHERE "id" = ?', [
            order,
            entry.groupId ?? null,
            entry.id,
          ]);
        }
      },
      touch: async (dayId) => {
        const day = await selectById(db, ROUTINE_DAYS, dayId);
        if (day) await touch(day.routineId);
      },
      transaction: (fn) => inTransaction(db, fn),
      now,
    },
    'PlannedGroup',
    'day',
  );

  const detail = async (routine: Routine): Promise<RoutineDetail> => {
    const days = await daysOf(routine.id);
    const readOnly = isWrittenByCoach(routine);
    return {
      ...withReadOnly(routine),
      days: await Promise.all(days.map((d) => dayDetail(d, readOnly))),
    };
  };

  /** Rewrites `order` as 0..n-1 following the current order. */
  const renumber = async (
    table: 'routine_days' | 'planned_exercises',
    parentCol: string,
    parentId: ID,
  ) => {
    const rows = await db.all<{ id: string; order: number }>(
      `SELECT "id", "order" FROM ${table} WHERE "${parentCol}" = ? ORDER BY "order", rowid`,
      [parentId],
    );
    for (const [i, row] of rows.entries()) {
      if (row.order !== i)
        await db.run(`UPDATE ${table} SET "order" = ? WHERE "id" = ?`, [i, row.id]);
    }
  };

  return {
    async list(options) {
      const rows = await db.all(
        `SELECT r.*, (SELECT COUNT(*) FROM routine_days d WHERE d."routineId" = r."id") AS "dayCount"
         FROM routines r ${options?.includeArchived ? '' : 'WHERE r."archived" = 0'}
         ORDER BY r."isActive" DESC, r."updatedAt" DESC, r.rowid DESC`,
      );
      return rows.map((row) => ({
        ...withReadOnly(fromRow(ROUTINES, row)),
        dayCount: Number(row.dayCount),
      }));
    },

    async getById(id) {
      const found = await selectById(db, ROUTINES, id);
      return found ? detail(found) : null;
    },

    async getActive() {
      const [found] = await selectAll(db, ROUTINES, '"isActive" = 1 AND "archived" = 0');
      return found ? detail(found) : null;
    },

    async create(input) {
      const ts = now();
      const routine: Routine = {
        id: newId(),
        name: assertRoutineName(input.name),
        isActive: false,
        archived: false,
        createdAt: ts,
        updatedAt: ts,
        ownerId: LOCAL_USER_ID,
        createdBy: LOCAL_USER_ID,
        authorId: LOCAL_USER_ID,
      };
      await inTransaction(db, async () => {
        await insertRow(db, ROUTINES, routine);
        await insertRow(db, ROUTINE_WEEKS, { id: newId(), routineId: routine.id, order: 0 });
      });
      return routine;
    },

    async update(id, patch) {
      const routine = await getRoutine(id);
      // Archiving and unarchiving stay allowed on an assigned program; renaming does not.
      if (patch.name !== undefined) assertRoutineWritable(routine);
      if (patch.name !== undefined) routine.name = assertRoutineName(patch.name);
      if (patch.archived !== undefined) {
        routine.archived = patch.archived;
        if (patch.archived) routine.isActive = false;
      }
      routine.updatedAt = now();
      await updateRow(db, ROUTINES, routine);
      return routine;
    },

    async setActive(id) {
      if (id !== null) await getRoutine(id);
      await inTransaction(db, async () => {
        await db.run('UPDATE routines SET "isActive" = 0');
        if (id !== null) {
          await db.run('UPDATE routines SET "isActive" = 1, "archived" = 0 WHERE "id" = ?', [id]);
        }
      });
    },

    async duplicate(id) {
      const source = await getRoutine(id);
      const ts = now();
      const copy: Routine = {
        ...source,
        id: newId(),
        name: copyName(source.name),
        isActive: false,
        archived: false,
        createdAt: ts,
        updatedAt: ts,
        authorId: source.ownerId,
      };
      // The copy is the owner's own program: it has no coach behind it.
      delete copy.authorName;
      const days = await daysOf(id);
      const views = await Promise.all(days.map((d) => resolved(d.id)));
      await inTransaction(db, async () => {
        await insertRow(db, ROUTINES, copy);
        const weekIds = new Map<ID, ID>();
        for (const week of await weeksOf(id)) {
          const weekCopy: RoutineWeek = { ...week, id: newId(), routineId: copy.id };
          weekIds.set(week.id, weekCopy.id);
          await insertRow(db, ROUTINE_WEEKS, weekCopy);
        }
        const fallbackWeek = (await firstWeek(copy.id)).id;
        for (const [i, day] of days.entries()) {
          const dayCopy: RoutineDay = {
            ...day,
            id: newId(),
            routineId: copy.id,
            weekId:
              (day.weekId === undefined ? undefined : weekIds.get(day.weekId)) ?? fallbackWeek,
          };
          await insertRow(db, ROUTINE_DAYS, dayCopy);
          const groupIds = new Map<ID, ID>();
          for (const group of views[i]?.groups ?? []) {
            const groupCopy: PlannedGroup = {
              ...group,
              id: newId(),
              dayId: dayCopy.id,
              createdAt: ts,
              updatedAt: ts,
            };
            groupIds.set(group.id, groupCopy.id);
            await insertRow(db, PLANNED_GROUPS, groupCopy);
          }
          for (const p of views[i]?.items ?? []) {
            const groupId = p.groupId === undefined ? undefined : groupIds.get(p.groupId);
            const plannedCopy: PlannedExercise = { ...p, id: newId(), dayId: dayCopy.id };
            if (groupId === undefined) delete plannedCopy.groupId;
            else plannedCopy.groupId = groupId;
            await insertRow(db, PLANNED_EXERCISES, plannedCopy);
          }
        }
      });
      return copy;
    },

    async delete(id) {
      assertRoutineWritable(await getRoutine(id));
      // ON DELETE CASCADE removes days and planned exercises; workouts keep (routineId -> NULL).
      await inTransaction(db, async () => {
        await tombstoneGroups('"dayId" IN (SELECT "id" FROM routine_days WHERE "routineId" = ?)', [
          id,
        ]);
        await db.run('DELETE FROM routines WHERE "id" = ?', [id]);
      });
    },

    async getDay(dayId) {
      const day = await selectById(db, ROUTINE_DAYS, dayId);
      if (!day) return null;
      const routine = await selectById(db, ROUTINES, day.routineId);
      return dayDetail(day, routine !== null && isWrittenByCoach(routine));
    },

    async addDay(routineId, input) {
      assertRoutineWritable(await getRoutine(routineId));
      const name = assertRoutineName(input.name);
      return inTransaction(db, async () => {
        const day: RoutineDay = {
          id: newId(),
          routineId,
          weekId: (await firstWeek(routineId)).id,
          name,
          order: (await daysOf(routineId)).length,
        };
        await insertRow(db, ROUTINE_DAYS, day);
        await touch(routineId);
        return day;
      });
    },

    async updateDay(dayId, patch) {
      const day = await getDayRow(dayId);
      await assertDayWritable(day);
      if (patch.name !== undefined) day.name = assertRoutineName(patch.name);
      await inTransaction(db, async () => {
        await updateRow(db, ROUTINE_DAYS, day);
        await touch(day.routineId);
      });
      return day;
    },

    async deleteDay(dayId) {
      const day = await getDayRow(dayId);
      await assertDayWritable(day);
      await inTransaction(db, async () => {
        await tombstoneGroups('"dayId" = ?', [dayId]);
        await db.run('DELETE FROM routine_days WHERE "id" = ?', [dayId]);
        await renumber('routine_days', 'routineId', day.routineId);
        await touch(day.routineId);
      });
    },

    async reorderDays(routineId, orderedDayIds) {
      assertRoutineWritable(await getRoutine(routineId));
      const days = await daysOf(routineId);
      assertSameIds(
        days.map((d) => d.id),
        orderedDayIds,
        'orderedDayIds',
      );
      await inTransaction(db, async () => {
        for (const [i, id] of orderedDayIds.entries()) {
          await db.run('UPDATE routine_days SET "order" = ? WHERE "id" = ?', [i, id]);
        }
        await touch(routineId);
      });
    },

    async addPlannedExercises(dayId, inputs) {
      const day = await getDayRow(dayId);
      await assertDayWritable(day);
      // Validate everything before writing so the call is all-or-nothing.
      const rows: {
        input: NewPlannedExerciseInput;
        fields: ReturnType<typeof buildPlannedFields>;
      }[] = [];
      for (const input of inputs) {
        const exercise = await selectById(db, EXERCISES, input.exerciseId);
        if (!exercise) throw new NotFoundError('Exercise', input.exerciseId);
        rows.push({ input, fields: buildPlannedFields(input, exercise.trackingType) });
      }
      return inTransaction(db, async () => {
        const start = (await plannedOf(dayId)).length;
        const created: PlannedExercise[] = [];
        for (const [i, { input, fields }] of rows.entries()) {
          const planned: PlannedExercise = compact({
            id: newId(),
            dayId,
            exerciseId: input.exerciseId,
            order: start + i,
            ...fields,
          });
          await insertRow(db, PLANNED_EXERCISES, planned);
          created.push(planned);
        }
        await touch(day.routineId);
        return created;
      });
    },

    async updatePlannedExercise(id, patch) {
      const current = await getPlanned(id);
      await assertPlannedWritable(current);
      const exerciseId = patch.exerciseId ?? current.exerciseId;
      const exercise = await selectById(db, EXERCISES, exerciseId);
      if (!exercise) throw new NotFoundError('Exercise', exerciseId);
      const next = patchPlannedExercise(current, patch, exercise.trackingType);
      const day = await selectById(db, ROUTINE_DAYS, next.dayId);
      await inTransaction(db, async () => {
        await updateRow(db, PLANNED_EXERCISES, next);
        if (day) await touch(day.routineId);
      });
      return next;
    },

    async deletePlannedExercise(id) {
      const current = await getPlanned(id);
      await assertPlannedWritable(current);
      const day = await selectById(db, ROUTINE_DAYS, current.dayId);
      await inTransaction(db, async () => {
        await db.run('DELETE FROM planned_exercises WHERE "id" = ?', [id]);
        await renumber('planned_exercises', 'dayId', current.dayId);
        await groupOps.afterItemRemoved(current.dayId, current);
        if (day) await touch(day.routineId);
      });
    },

    async reorderPlannedExercises(dayId, orderedIds) {
      const day = await getDayRow(dayId);
      await assertDayWritable(day);
      assertSameIds(
        (await plannedOf(dayId)).map((p) => p.id),
        orderedIds,
        'orderedIds',
      );
      assertReorderKeepsGroups(await plannedOf(dayId), await groupsOf(dayId), orderedIds);
      await inTransaction(db, async () => {
        for (const [i, id] of orderedIds.entries()) {
          await db.run('UPDATE planned_exercises SET "order" = ? WHERE "id" = ?', [i, id]);
        }
        await touch(day.routineId);
      });
    },

    async createPlannedGroup(dayId, plannedExerciseIds, rests) {
      await assertDayWritable(await getDayRow(dayId));
      return groupOps.create(dayId, plannedExerciseIds, rests);
    },
    async updatePlannedGroup(groupId, patch) {
      await assertGroupIdWritable(groupId);
      return groupOps.update(groupId, patch);
    },
    async addToPlannedGroup(groupId, plannedExerciseIds) {
      await assertGroupIdWritable(groupId);
      return groupOps.addTo(groupId, plannedExerciseIds);
    },
    async removeFromPlannedGroup(plannedExerciseId) {
      const planned = await selectById(db, PLANNED_EXERCISES, plannedExerciseId);
      if (planned) await assertPlannedWritable(planned);
      return groupOps.removeFrom(plannedExerciseId);
    },
    async deletePlannedGroup(groupId) {
      await assertGroupIdWritable(groupId);
      return groupOps.remove(groupId);
    },
    async restorePlannedGroup(groupId, plannedExerciseIds) {
      await assertGroupIdWritable(groupId);
      return groupOps.restore(groupId, plannedExerciseIds);
    },
  };
}
