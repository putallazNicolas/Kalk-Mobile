import type {
  GroupRests,
  ID,
  NewPlannedExerciseInput,
  RepsMode,
  RoutineDayDetail,
} from '@gym/core';
import { NAME_MAX_LENGTH } from '@gym/core';

/** One planned exercise as it travels in the clipboard: plain data, no ids of its own. */
export interface ClipItem {
  exerciseId: ID;
  repsMode: RepsMode;
  plannedSets: NewPlannedExerciseInput['plannedSets'];
  restSeconds?: number;
  /** Index into `Clip.groups`; undefined = not grouped in the copy. */
  groupIndex?: number;
  /** Exercise name at copy time, for the toasts. */
  name: string;
}

/** What "Copiar" puts aside: a whole day or a few of its exercises (day order). */
export interface Clip {
  kind: 'day' | 'exercises';
  sourceDayName: string;
  items: ClipItem[];
  groups: GroupRests[];
}

/**
 * Builds a clip from a day. Group rule (DECISIONS): a group travels only when at least two of its
 * members are copied (it is recreated in the paste with the same rests); a lone member is pasted
 * ungrouped, because a group of one does not exist.
 */
export function clipFromDay(
  day: RoutineDayDetail,
  nameOf: (exerciseId: ID) => string,
  selection?: readonly ID[],
): Clip {
  const picked = selection ? new Set(selection) : null;
  const chosen = day.exercises.filter((e) => !picked || picked.has(e.id));
  const members = new Map<ID, number>();
  for (const e of chosen) if (e.groupId) members.set(e.groupId, (members.get(e.groupId) ?? 0) + 1);
  const groups: GroupRests[] = [];
  const indexOf = new Map<ID, number>();
  const items = chosen.map((e): ClipItem => {
    let groupIndex: number | undefined;
    const group = e.groupId ? day.groups.find((g) => g.id === e.groupId) : undefined;
    if (group && (members.get(group.id) ?? 0) >= 2) {
      let index = indexOf.get(group.id);
      if (index === undefined) {
        index = groups.length;
        indexOf.set(group.id, index);
        groups.push({
          restBetweenExercisesSeconds: group.restBetweenExercisesSeconds,
          restBetweenRoundsSeconds: group.restBetweenRoundsSeconds,
        });
      }
      groupIndex = index;
    }
    return {
      exerciseId: e.exerciseId,
      repsMode: e.repsMode,
      plannedSets: e.plannedSets.map((s) => ({ ...s })),
      ...(e.restSeconds === undefined ? {} : { restSeconds: e.restSeconds }),
      ...(groupIndex === undefined ? {} : { groupIndex }),
      name: nameOf(e.exerciseId),
    };
  });
  return {
    kind: selection ? 'exercises' : 'day',
    sourceDayName: day.name,
    items,
    groups,
  };
}

/** "Press banca", "Press banca y Remo", "Press banca, Remo y Sentadilla", "5 ejercicios". */
export function namesLabel(names: readonly string[]): string {
  if (names.length === 0) return 'nada';
  if (names.length === 1) return names[0] as string;
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
  return `${names.length} ejercicios`;
}

/** «Copiado: Torso A» (a day) or «Copiado: Press banca y Remo con barra» (exercises). */
export function copiedToast(clip: Clip): string {
  return `Copiado: ${clip.kind === 'day' ? clip.sourceDayName : namesLabel(clip.items.map((i) => i.name))}`;
}

/** «Pegado: Press banca y Remo con barra en Torso B». */
export function pastedToast(clip: Clip, targetDayName: string): string {
  return `Pegado: ${namesLabel(clip.items.map((i) => i.name))} en ${targetDayName}`;
}

/** `base` + `suffix`, with the base cut so the whole name fits the repos' NAME_MAX_LENGTH. */
export function fitName(base: string, suffix: string): string {
  const room = NAME_MAX_LENGTH - suffix.length;
  const trimmed = base.trim();
  const cut = trimmed.length > room ? trimmed.slice(0, Math.max(1, room)).trimEnd() : trimmed;
  return `${cut}${suffix}`.slice(0, NAME_MAX_LENGTH);
}

/** «Piernas A (copia)». */
export function dayCopyName(name: string): string {
  return fitName(name, ' (copia)');
}

/** «Fuerza 4 días · Lautaro» for a student, «Fuerza 4 días (copia)» without one. */
export function routineCopyName(name: string, student?: string): string {
  const who = student?.trim();
  return who ? fitName(name, ` · ${who}`) : fitName(name, ' (copia)');
}
