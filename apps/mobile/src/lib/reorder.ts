/** Returns ids with the element at `index` moved by `delta` (-1 up, +1 down); same array if out of range. */
export function moveId(ids: string[], index: number, delta: -1 | 1): string[] {
  const target = index + delta;
  if (target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  const a = next[index];
  const b = next[target];
  if (a === undefined || b === undefined) return ids;
  next[index] = b;
  next[target] = a;
  return next;
}

/** An exercise with every set done: it stays on top and cannot move (reorder sheet, exercise menu). */
export function isFinishedExercise(e: { sets: { completed: boolean }[] }): boolean {
  return e.sets.length > 0 && e.sets.every((s) => s.completed);
}

interface UnitItem {
  id: string;
  groupId?: string | undefined;
  sets: { completed: boolean }[];
}

/**
 * What moves as one: a group (all its members, wherever the list has them) or an exercise on its own.
 * The data never lets a group split (`reorderWorkoutExercises` refuses), so the screen and the sheet
 * move whole units instead of single exercises.
 */
export function unitsOf<E extends UnitItem>(list: E[]): E[][] {
  const units: E[][] = [];
  const byGroup = new Map<string, E[]>();
  for (const e of list) {
    if (e.groupId === undefined) {
      units.push([e]);
      continue;
    }
    const unit = byGroup.get(e.groupId);
    if (unit) unit.push(e);
    else {
      const created = [e];
      byGroup.set(e.groupId, created);
      units.push(created);
    }
  }
  return units;
}

/** A unit with every set of every member done: it stays on top and cannot move. */
export const isFinishedUnit = (unit: UnitItem[]): boolean => unit.every(isFinishedExercise);

/** The unit lists as the reorder works them: finished ones locked on top, the others movable. */
export function splitUnits<E extends UnitItem>(list: E[]): { finished: E[][]; pending: E[][] } {
  const units = unitsOf(list);
  return {
    finished: units.filter(isFinishedUnit),
    pending: units.filter((u) => !isFinishedUnit(u)),
  };
}

/**
 * The new order of every id after moving the unit of `id` one place (-1 up, +1 down) among the
 * pending ones; finished units first. Null when `id` cannot move that way.
 */
export function reorderedIds<E extends UnitItem>(
  list: E[],
  id: string,
  delta: -1 | 1,
): string[] | null {
  const { finished, pending } = splitUnits(list);
  const from = pending.findIndex((u) => u.some((e) => e.id === id));
  const to = from + delta;
  if (from < 0 || to < 0 || to >= pending.length) return null;
  const moved = [...pending];
  [moved[from], moved[to]] = [moved[to]!, moved[from]!];
  return [...finished, ...moved].flat().map((e) => e.id);
}
