import type { DataSnapshot, RoutineWeek } from './contracts';
import { newId } from './utils';

/**
 * A snapshot with the V2 weeks. `DataSnapshot` (contracts) has no `routineWeeks` yet: until the
 * orchestrator adds it (optional), core carries it as an extra property of the same object.
 */
export type WeeksSnapshot = DataSnapshot & { routineWeeks?: RoutineWeek[] };

/**
 * Makes weeks consistent: every routine has at least one week and every day has a `weekId` of its
 * own routine (days of older files and snapshots go to the routine's first week). Weeks of
 * missing routines are dropped. Pure: returns new arrays, never mutates the input.
 */
export function completeWeeks(snapshot: WeeksSnapshot): {
  routineWeeks: RoutineWeek[];
  routineDays: DataSnapshot['routineDays'];
} {
  const routineIds = new Set(snapshot.routines.map((r) => r.id));
  const weeks = (snapshot.routineWeeks ?? [])
    .filter((w) => routineIds.has(w.routineId))
    .map((w) => ({ ...w }));
  const firstOf = new Map<string, RoutineWeek>();
  for (const week of [...weeks].sort((a, b) => a.order - b.order)) {
    if (!firstOf.has(week.routineId)) firstOf.set(week.routineId, week);
  }
  for (const routine of snapshot.routines) {
    if (firstOf.has(routine.id)) continue;
    const week: RoutineWeek = { id: newId(), routineId: routine.id, order: 0 };
    weeks.push(week);
    firstOf.set(routine.id, week);
  }
  const weekById = new Map(weeks.map((w) => [w.id, w]));
  const routineDays = snapshot.routineDays.map((day) => {
    const current = day.weekId === undefined ? undefined : weekById.get(day.weekId);
    if (current && current.routineId === day.routineId) return { ...day };
    return { ...day, weekId: firstOf.get(day.routineId)?.id };
  });
  return { routineWeeks: weeks, routineDays };
}
