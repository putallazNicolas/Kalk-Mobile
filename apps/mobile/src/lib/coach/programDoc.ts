import type {
  ProgramDayDoc,
  ProgramDoc,
  ProgramExerciseDoc,
  ProgramWeekDoc,
  Repositories,
  RoutineDayDetail,
} from '@gym/core';

/** Catalog exercises (`seed-*`) exist on every phone: only the coach's own travel with the program. */
const isCatalog = (id: string) => id.startsWith('seed-');

/**
 * A routine as the tree `POST /coach/assignments` takes (docs/V3-PLAN.md §3): the routine's single
 * week with its days, groups and planned exercises, plus the coach's own exercises it uses.
 * Null when the routine no longer exists.
 */
export async function buildProgramDoc(
  repos: Repositories,
  routineId: string,
): Promise<ProgramDoc | null> {
  const routine = await repos.routines.getById(routineId);
  if (!routine) return null;
  const used = [...new Set(routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
  const exercises = (await repos.exercises.getByIds(used.filter((id) => !isCatalog(id)))).map(
    (e): ProgramExerciseDoc => ({
      id: e.id,
      name: e.name,
      muscleGroup: e.muscleGroup,
      ...(e.secondaryMuscleGroups ? { secondaryMuscleGroups: e.secondaryMuscleGroups } : {}),
      ...(e.equipment ? { equipment: e.equipment } : {}),
      trackingType: e.trackingType,
      ...(e.usesLoad === undefined ? {} : { usesLoad: e.usesLoad }),
      movementPattern: e.movementPattern,
    }),
  );
  const toDay = (day: RoutineDayDetail): ProgramDayDoc => ({
    id: day.id,
    name: day.name,
    groups: day.groups.map((g) => ({
      id: g.id,
      restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
      restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
    })),
    exercises: day.exercises.map((x) => ({
      id: x.id,
      exerciseId: x.exerciseId,
      ...(x.groupId ? { groupId: x.groupId } : {}),
      repsMode: x.repsMode,
      plannedSets: x.plannedSets.map((s) => ({
        reps: s.reps,
        ...(s.durationSeconds === undefined ? {} : { durationSeconds: s.durationSeconds }),
        ...(s.weightKg === undefined ? {} : { weightKg: s.weightKg }),
      })),
      ...(x.restSeconds === undefined ? {} : { restSeconds: x.restSeconds }),
    })),
  });
  return {
    name: routine.name,
    weeks: await weeksOf(repos, routine.id, routine.days, toDay),
    exercises,
  };
}

/**
 * A routine's weeks (V2: Program → Week → Day). Almost every routine has one: then its days are the
 * week and nothing else is read. With more, the weeks come in their own order from the backup.
 */
async function weeksOf(
  repos: Repositories,
  routineId: string,
  days: RoutineDayDetail[],
  toDay: (day: RoutineDayDetail) => ProgramDayDoc,
): Promise<ProgramWeekDoc[]> {
  const single: ProgramWeekDoc[] = [{ id: `${routineId}:w1`, days: days.map(toDay) }];
  if (new Set(days.map((d) => d.weekId ?? '')).size <= 1) return single;
  const snapshot = await repos.backup.snapshot();
  const weeks = (snapshot.routineWeeks ?? [])
    .filter((w) => w.routineId === routineId)
    .sort((a, b) => a.order - b.order);
  const docs = weeks
    .map((w) => ({
      id: w.id,
      ...(w.name ? { name: w.name } : {}),
      days: days.filter((d) => d.weekId === w.id).map(toDay),
    }))
    .filter((w) => w.days.length > 0);
  return docs.length > 0 ? docs : single;
}
