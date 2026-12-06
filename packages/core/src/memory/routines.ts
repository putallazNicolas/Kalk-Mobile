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
  assertRoutineName,
  assertSameIds,
  buildPlannedFields,
  clonePlannedExercise,
  compact,
  copyName,
  createGroupOps,
  patchPlannedExercise,
  resolveGroups,
} from '../rules';
import { newId } from '../utils';
import type { MemoryContext } from './state';

export function createRoutineRepo({ state, now }: MemoryContext): RoutineRepo {
  const getRoutine = (id: ID): Routine => {
    const found = state.routines.get(id);
    if (!found) throw new NotFoundError('Routine', id);
    return found;
  };
  const getDayRow = (id: ID): RoutineDay => {
    const found = state.routineDays.get(id);
    if (!found) throw new NotFoundError('RoutineDay', id);
    return found;
  };
  const getPlanned = (id: ID): PlannedExercise => {
    const found = state.plannedExercises.get(id);
    if (!found) throw new NotFoundError('PlannedExercise', id);
    return found;
  };

  const weeksOf = (routineId: ID): RoutineWeek[] =>
    [...state.routineWeeks.values()]
      .filter((w) => w.routineId === routineId)
      .sort((a, b) => a.order - b.order);

  /** The routine's first week, created if a routine somehow has none (V2: one week per routine). */
  const firstWeek = (routineId: ID): RoutineWeek => {
    const [found] = weeksOf(routineId);
    if (found) return found;
    const week: RoutineWeek = { id: newId(), routineId, order: 0 };
    state.routineWeeks.set(week.id, week);
    return week;
  };

  const touch = (routineId: ID): void => {
    const routine = state.routines.get(routineId);
    if (routine) routine.updatedAt = now();
  };

  const daysOf = (routineId: ID): RoutineDay[] =>
    [...state.routineDays.values()]
      .filter((d) => d.routineId === routineId)
      .sort((a, b) => a.order - b.order);

  const plannedOf = (dayId: ID): PlannedExercise[] =>
    [...state.plannedExercises.values()]
      .filter((p) => p.dayId === dayId)
      .sort((a, b) => a.order - b.order);

  const groupsOf = (dayId: ID): PlannedGroup[] =>
    [...state.plannedGroups.values()].filter((g) => g.dayId === dayId);

  /** The day's exercises and live groups as they are read (see `resolveGroups`). */
  const resolved = (dayId: ID) => resolveGroups(plannedOf(dayId), groupsOf(dayId));

  const dayDetail = (day: RoutineDay): RoutineDayDetail => {
    const view = resolved(day.id);
    return {
      ...day,
      exercises: view.items.map(clonePlannedExercise),
      groups: view.groups.map((g) => ({ ...g })),
    };
  };

  const groupOps = createGroupOps<PlannedExercise, PlannedGroup>(
    {
      assertParent: async (dayId) => {
        getDayRow(dayId);
      },
      getItem: async (id) => getPlanned(id),
      parentOfItem: (p) => p.dayId,
      getGroup: async (id) => {
        const found = state.plannedGroups.get(id);
        if (!found) throw new NotFoundError('PlannedGroup', id);
        return { ...found };
      },
      parentOfGroup: (g) => g.dayId,
      itemsOf: async (dayId) => plannedOf(dayId),
      groupsOf: async (dayId) => groupsOf(dayId),
      newGroup: (dayId, rests, at) => ({
        id: newId(),
        dayId,
        ...rests,
        createdAt: at,
        updatedAt: at,
      }),
      insertGroup: async (g) => {
        state.plannedGroups.set(g.id, { ...g });
      },
      saveGroup: async (g) => {
        state.plannedGroups.set(g.id, { ...g });
      },
      writeLayout: async (_dayId, layout) => {
        layout.forEach((entry, order) => {
          const planned = getPlanned(entry.id);
          planned.order = order;
          if (entry.groupId === undefined) delete planned.groupId;
          else planned.groupId = entry.groupId;
        });
      },
      touch: async (dayId) => {
        const day = state.routineDays.get(dayId);
        if (day) touch(day.routineId);
      },
      transaction: (fn) => fn(),
      now,
    },
    'PlannedGroup',
    'day',
  );

  const detail = (routine: Routine): RoutineDetail => ({
    ...routine,
    days: daysOf(routine.id).map(dayDetail),
  });

  const renumberDays = (routineId: ID): void => {
    daysOf(routineId).forEach((d, i) => {
      d.order = i;
    });
  };
  const renumberPlanned = (dayId: ID): void => {
    plannedOf(dayId).forEach((p, i) => {
      p.order = i;
    });
  };

  const deleteDayCascade = (dayId: ID): void => {
    // Its groups stay as tombstones (V2 sync) while the rows around them go.
    const at = now();
    for (const g of groupsOf(dayId)) {
      if (g.deletedAt === undefined) {
        state.plannedGroups.set(g.id, { ...g, updatedAt: at, deletedAt: at });
      }
    }
    for (const p of plannedOf(dayId)) state.plannedExercises.delete(p.id);
    state.routineDays.delete(dayId);
    // Past workouts survive without the link to the removed day.
    for (const w of state.workouts.values()) {
      if (w.dayId === dayId) delete w.dayId;
    }
  };

  return {
    async list(options) {
      const all = [...state.routines.values()];
      const visible = options?.includeArchived ? all : all.filter((r) => !r.archived);
      // Array.prototype.sort is stable; reverse first so later-created wins ties.
      return visible
        .reverse()
        .sort((a, b) => {
          if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
          return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;
        })
        .map((r) => ({ ...r, dayCount: daysOf(r.id).length }));
    },

    async getById(id) {
      const found = state.routines.get(id);
      return found ? detail(found) : null;
    },

    async getActive() {
      const found = [...state.routines.values()].find((r) => r.isActive && !r.archived);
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
      state.routines.set(routine.id, routine);
      firstWeek(routine.id);
      return { ...routine };
    },

    async update(id, patch) {
      const routine = getRoutine(id);
      if (patch.name !== undefined) routine.name = assertRoutineName(patch.name);
      if (patch.archived !== undefined) {
        routine.archived = patch.archived;
        if (patch.archived) routine.isActive = false;
      }
      routine.updatedAt = now();
      return { ...routine };
    },

    async setActive(id) {
      if (id === null) {
        for (const r of state.routines.values()) r.isActive = false;
        return;
      }
      const target = getRoutine(id);
      for (const r of state.routines.values()) r.isActive = false;
      target.isActive = true;
      target.archived = false;
    },

    async duplicate(id) {
      const source = getRoutine(id);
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
      state.routines.set(copy.id, copy);
      const weekIds = new Map<ID, ID>();
      for (const week of weeksOf(id)) {
        const weekCopy: RoutineWeek = { ...week, id: newId(), routineId: copy.id };
        weekIds.set(week.id, weekCopy.id);
        state.routineWeeks.set(weekCopy.id, weekCopy);
      }
      const fallbackWeek = firstWeek(copy.id).id;
      for (const day of daysOf(id)) {
        const dayCopy: RoutineDay = {
          ...day,
          id: newId(),
          routineId: copy.id,
          weekId: (day.weekId === undefined ? undefined : weekIds.get(day.weekId)) ?? fallbackWeek,
        };
        state.routineDays.set(dayCopy.id, dayCopy);
        const view = resolved(day.id);
        const groupIds = new Map<ID, ID>();
        for (const group of view.groups) {
          const groupCopy: PlannedGroup = {
            ...group,
            id: newId(),
            dayId: dayCopy.id,
            createdAt: ts,
            updatedAt: ts,
          };
          groupIds.set(group.id, groupCopy.id);
          state.plannedGroups.set(groupCopy.id, groupCopy);
        }
        for (const planned of view.items) {
          const plannedCopy: PlannedExercise = {
            ...clonePlannedExercise(planned),
            id: newId(),
            dayId: dayCopy.id,
          };
          const groupId = planned.groupId === undefined ? undefined : groupIds.get(planned.groupId);
          if (groupId === undefined) delete plannedCopy.groupId;
          else plannedCopy.groupId = groupId;
          state.plannedExercises.set(plannedCopy.id, plannedCopy);
        }
      }
      return { ...copy };
    },

    async delete(id) {
      getRoutine(id);
      for (const day of daysOf(id)) deleteDayCascade(day.id);
      for (const week of weeksOf(id)) state.routineWeeks.delete(week.id);
      state.routines.delete(id);
      for (const w of state.workouts.values()) {
        if (w.routineId === id) delete w.routineId;
      }
    },

    async getDay(dayId) {
      const day = state.routineDays.get(dayId);
      return day ? dayDetail(day) : null;
    },

    async addDay(routineId, input) {
      getRoutine(routineId);
      const day: RoutineDay = {
        id: newId(),
        routineId,
        weekId: firstWeek(routineId).id,
        name: assertRoutineName(input.name),
        order: daysOf(routineId).length,
      };
      state.routineDays.set(day.id, day);
      touch(routineId);
      return { ...day };
    },

    async updateDay(dayId, patch) {
      const day = getDayRow(dayId);
      if (patch.name !== undefined) day.name = assertRoutineName(patch.name);
      touch(day.routineId);
      return { ...day };
    },

    async deleteDay(dayId) {
      const day = getDayRow(dayId);
      deleteDayCascade(dayId);
      renumberDays(day.routineId);
      touch(day.routineId);
    },

    async reorderDays(routineId, orderedDayIds) {
      getRoutine(routineId);
      const days = daysOf(routineId);
      assertSameIds(
        days.map((d) => d.id),
        orderedDayIds,
        'orderedDayIds',
      );
      orderedDayIds.forEach((id, i) => {
        const day = state.routineDays.get(id);
        if (day) day.order = i;
      });
      touch(routineId);
    },

    async addPlannedExercises(dayId, inputs: NewPlannedExerciseInput[]) {
      const day = getDayRow(dayId);
      // Validate everything before mutating so the call is all-or-nothing.
      const rows = inputs.map((input) => {
        const exercise = state.exercises.get(input.exerciseId);
        if (!exercise) throw new NotFoundError('Exercise', input.exerciseId);
        return { input, fields: buildPlannedFields(input, exercise.trackingType) };
      });
      const start = plannedOf(dayId).length;
      const created = rows.map(({ input, fields }, i): PlannedExercise => {
        const planned: PlannedExercise = compact({
          id: newId(),
          dayId,
          exerciseId: input.exerciseId,
          order: start + i,
          ...fields,
        });
        state.plannedExercises.set(planned.id, planned);
        return planned;
      });
      touch(day.routineId);
      return created.map(clonePlannedExercise);
    },

    async updatePlannedExercise(id, patch) {
      const current = getPlanned(id);
      const exercise = state.exercises.get(patch.exerciseId ?? current.exerciseId);
      if (!exercise) throw new NotFoundError('Exercise', patch.exerciseId ?? current.exerciseId);
      const next = patchPlannedExercise(current, patch, exercise.trackingType);
      state.plannedExercises.set(id, next);
      const day = state.routineDays.get(next.dayId);
      if (day) touch(day.routineId);
      return clonePlannedExercise(next);
    },

    async deletePlannedExercise(id) {
      const current = { ...getPlanned(id) };
      state.plannedExercises.delete(id);
      renumberPlanned(current.dayId);
      await groupOps.afterItemRemoved(current.dayId, current);
      const day = state.routineDays.get(current.dayId);
      if (day) touch(day.routineId);
    },

    async reorderPlannedExercises(dayId, orderedIds) {
      const day = getDayRow(dayId);
      assertSameIds(
        plannedOf(dayId).map((p) => p.id),
        orderedIds,
        'orderedIds',
      );
      assertReorderKeepsGroups(plannedOf(dayId), groupsOf(dayId), orderedIds);
      orderedIds.forEach((id, i) => {
        const planned = state.plannedExercises.get(id);
        if (planned) planned.order = i;
      });
      touch(day.routineId);
    },

    async createPlannedGroup(dayId, plannedExerciseIds, rests) {
      return { ...(await groupOps.create(dayId, plannedExerciseIds, rests)) };
    },
    async updatePlannedGroup(groupId, patch) {
      return { ...(await groupOps.update(groupId, patch)) };
    },
    async addToPlannedGroup(groupId, plannedExerciseIds) {
      return { ...(await groupOps.addTo(groupId, plannedExerciseIds)) };
    },
    async removeFromPlannedGroup(plannedExerciseId) {
      await groupOps.removeFrom(plannedExerciseId);
    },
    async deletePlannedGroup(groupId) {
      await groupOps.remove(groupId);
    },
    async restorePlannedGroup(groupId, plannedExerciseIds) {
      return { ...(await groupOps.restore(groupId, plannedExerciseIds)) };
    },
  };
}
