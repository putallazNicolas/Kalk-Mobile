import type {
  ID,
  NewPlannedExerciseInput,
  PlannedExercise,
  Repositories,
  RoutineDayDetail,
} from '@gym/core';
import { NotFoundError, ValidationError } from '@gym/core';

import { type Cell, parseCell } from './cells';
import {
  type Clip,
  clipFromDay,
  copiedToast,
  dayCopyName,
  namesLabel,
  pastedToast,
  routineCopyName,
} from './clipboard';

type Repos = Pick<Repositories, 'routines' | 'exercises'>;

export interface ActionResult {
  /** The «aviso» text; every action that changes data comes with «Deshacer». */
  toast: string;
  /** Ids of what was created, so the UI can highlight it ("lo pegado se ilumina"). */
  createdIds?: ID[];
}

export type CellResult = ({ ok: true } & ActionResult) | { ok: false; error: string };

interface UndoEntry {
  toast: string;
  run: () => Promise<void>;
}

export const MAX_UNDO = 50;

/**
 * Logic of the web routine builder (design/W4), UI-free. Everything goes through `RoutineRepo`, the
 * same one the phone's «Armar día» uses, so each action is persisted at once and the phone sees it.
 * Works over ONE RoutineWeek (V3: routines are fixed). Every mutating action pushes its inverse on an
 * undo stack (⌘/Ctrl + Z, «Deshacer» in the toast).
 */
export function createRoutineBuilder(repos: Repos) {
  const { routines, exercises } = repos;
  const undoStack: UndoEntry[] = [];

  const push = (entry: UndoEntry) => {
    undoStack.push(entry);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  };

  async function editableDay(dayId: ID): Promise<RoutineDayDetail> {
    const day = await routines.getDay(dayId);
    if (!day) throw new NotFoundError('RoutineDay', dayId);
    if (day.readOnly) throw new ValidationError('An assigned routine is read-only');
    return day;
  }

  async function namesOf(ids: ID[]): Promise<(id: ID) => string> {
    const found = await exercises.getByIds([...new Set(ids)]);
    const map = new Map(found.map((e) => [e.id, e.name] as const));
    return (id) => map.get(id) ?? '?';
  }

  /** Appends the clip to the day (new ids) and rebuilds its groups. */
  async function pasteInto(clip: Clip, dayId: ID): Promise<PlannedExercise[]> {
    const inputs: NewPlannedExerciseInput[] = clip.items.map((i) => ({
      exerciseId: i.exerciseId,
      repsMode: i.repsMode,
      plannedSets: i.plannedSets?.map((s) => ({ ...s })),
      ...(i.restSeconds === undefined ? {} : { restSeconds: i.restSeconds }),
    }));
    const created = inputs.length ? await routines.addPlannedExercises(dayId, inputs) : [];
    for (const [index, rests] of clip.groups.entries()) {
      const ids = clip.items.flatMap((item, at) =>
        item.groupIndex === index && created[at] ? [created[at].id] : [],
      );
      if (ids.length >= 2) await routines.createPlannedGroup(dayId, ids, rests);
    }
    return created;
  }

  async function removeQuietly(ids: ID[]) {
    for (const id of ids) {
      try {
        await routines.deletePlannedExercise(id);
      } catch (e) {
        if (!(e instanceof NotFoundError)) throw e;
      }
    }
  }

  return {
    /** Copies exercises of a day (or the whole day when `selection` is omitted). Nothing is written. */
    async copy(dayId: ID, selection?: readonly ID[]): Promise<{ clip: Clip; toast: string }> {
      const day = await routines.getDay(dayId);
      if (!day) throw new NotFoundError('RoutineDay', dayId);
      const nameOf = await namesOf(day.exercises.map((e) => e.exerciseId));
      const clip = clipFromDay(day, nameOf, selection);
      return { clip, toast: copiedToast(clip) };
    },

    /** Pastes at the end of `dayId`, in the same routine or another one. */
    async paste(clip: Clip, dayId: ID): Promise<ActionResult> {
      const day = await editableDay(dayId);
      if (clip.items.length === 0) throw new ValidationError('Nothing to paste');
      const created = await pasteInto(clip, dayId);
      const ids = created.map((c) => c.id);
      const toast = pastedToast(clip, day.name);
      push({ toast: `Deshecho: ${toast}`, run: () => removeQuietly(ids) });
      return { toast, createdIds: ids };
    },

    /** «Duplicar día»: a copy right after the original, named «Piernas A (copia)». */
    async duplicateDay(dayId: ID): Promise<ActionResult & { dayId: ID }> {
      const source = await routines.getDay(dayId);
      if (!source) throw new NotFoundError('RoutineDay', dayId);
      const routine = await routines.getById(source.routineId);
      if (!routine) throw new NotFoundError('Routine', source.routineId);
      if (routine.readOnly) throw new ValidationError('An assigned routine is read-only');
      const nameOf = await namesOf(source.exercises.map((e) => e.exerciseId));
      const created = await routines.addDay(routine.id, { name: dayCopyName(source.name) });
      await pasteInto(clipFromDay(source, nameOf), created.id);
      const order = routine.days.map((d) => d.id);
      order.splice(order.indexOf(dayId) + 1, 0, created.id);
      await routines.reorderDays(routine.id, order);
      push({
        toast: `Deshecho: Duplicar ${source.name}`,
        run: () => routines.deleteDay(created.id),
      });
      return { toast: `Duplicado: ${source.name}`, dayId: created.id };
    },

    /**
     * «Duplicar rutina»: with a student's name the copy is «Fuerza 4 días · Lautaro», else
     * «Fuerza 4 días (copia)». The copy is inactive (a copy to build another student's program).
     */
    async duplicateRoutine(
      routineId: ID,
      student?: string,
    ): Promise<ActionResult & { routineId: ID }> {
      const source = await routines.getById(routineId);
      if (!source) throw new NotFoundError('Routine', routineId);
      const copy = await routines.duplicate(routineId);
      const renamed = await routines.update(copy.id, {
        name: routineCopyName(source.name, student),
      });
      push({ toast: `Deshecho: Duplicar ${source.name}`, run: () => routines.delete(copy.id) });
      return { toast: `Duplicada: ${renamed.name}`, routineId: copy.id };
    },

    /** Applies what was typed in a grid cell. Invalid text changes nothing and returns the error. */
    async editCell(cell: Cell, text: string): Promise<CellResult> {
      await editableDay(cell.dayId);
      const day = await routines.getDay(cell.dayId);
      const planned = day?.exercises.find((e) => e.id === cell.plannedId);
      if (!planned) throw new NotFoundError('PlannedExercise', cell.plannedId);
      const parsed = parseCell(planned, cell.field, text);
      if (!parsed.ok) return parsed;
      const before = { repsMode: planned.repsMode, plannedSets: planned.plannedSets };
      await routines.updatePlannedExercise(planned.id, parsed.patch);
      push({
        toast: 'Deshecho: cambio de celda',
        run: async () => {
          await routines.updatePlannedExercise(planned.id, before);
        },
      });
      return { ok: true, toast: 'Guardado' };
    },

    /** ⌫ on an exercise. Undo puts it back where it was (new id), regrouped. */
    async deleteExercise(plannedId: ID, dayId: ID): Promise<ActionResult> {
      const day = await editableDay(dayId);
      const planned = day.exercises.find((e) => e.id === plannedId);
      if (!planned) throw new NotFoundError('PlannedExercise', plannedId);
      const name = (await namesOf([planned.exerciseId]))(planned.exerciseId);
      const originalOrder = day.exercises.map((e) => e.id);
      const group = planned.groupId ? day.groups.find((g) => g.id === planned.groupId) : undefined;
      const members = group ? day.exercises.filter((e) => e.groupId === group.id) : [];
      await routines.deletePlannedExercise(plannedId);
      push({
        toast: `Deshecho: borrar ${name}`,
        run: async () => {
          const [back] = await routines.addPlannedExercises(dayId, [
            {
              exerciseId: planned.exerciseId,
              repsMode: planned.repsMode,
              plannedSets: planned.plannedSets.map((s) => ({ ...s })),
              ...(planned.restSeconds === undefined ? {} : { restSeconds: planned.restSeconds }),
            },
          ]);
          if (!back) return;
          const newId = (id: ID) => (id === plannedId ? back.id : id);
          if (group) {
            const now = await routines.getDay(dayId);
            const live = now?.groups.find((g) => g.id === group.id);
            if (live) await routines.addToPlannedGroup(group.id, [back.id]);
            else
              await routines.restorePlannedGroup(
                group.id,
                members.map((m) => newId(m.id)),
              );
          }
          await routines.reorderPlannedExercises(dayId, originalOrder.map(newId));
        },
      });
      return { toast: `Borrado: ${name}` };
    },

    /** Deleting a day; undo recreates it (name, position, exercises and groups; new ids). */
    async deleteDay(dayId: ID): Promise<ActionResult> {
      const source = await routines.getDay(dayId);
      if (!source) throw new NotFoundError('RoutineDay', dayId);
      const routine = await routines.getById(source.routineId);
      if (!routine) throw new NotFoundError('Routine', source.routineId);
      if (routine.readOnly) throw new ValidationError('An assigned routine is read-only');
      const nameOf = await namesOf(source.exercises.map((e) => e.exerciseId));
      const clip = clipFromDay(source, nameOf);
      const order = routine.days.map((d) => d.id);
      await routines.deleteDay(dayId);
      push({
        toast: `Deshecho: borrar ${source.name}`,
        run: async () => {
          const back = await routines.addDay(routine.id, { name: source.name });
          await pasteInto(clip, back.id);
          await routines.reorderDays(
            routine.id,
            order.map((id) => (id === dayId ? back.id : id)),
          );
        },
      });
      return { toast: `Borrado: ${source.name}` };
    },

    canUndo: () => undoStack.length > 0,
    /** The toast of the next undo, or null. */
    undoLabel: () => undoStack[undoStack.length - 1]?.toast ?? null,
    /** ⌘/Ctrl + Z or the toast's «Deshacer». Returns the toast, or null when there is nothing to undo. */
    async undo(): Promise<string | null> {
      const entry = undoStack.pop();
      if (!entry) return null;
      await entry.run();
      return entry.toast;
    },
    /** Forget the history (e.g. when the coach opens another routine). */
    clearHistory: () => {
      undoStack.length = 0;
    },
  };
}

export type RoutineBuilder = ReturnType<typeof createRoutineBuilder>;
export { namesLabel };
