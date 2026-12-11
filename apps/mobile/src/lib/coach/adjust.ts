import type { ProgramDoc, WeightUnit } from '@gym/core';

import { formatNumber, kgToUnit } from '../format';

type DocExercise = ProgramDoc['weeks'][number]['days'][number]['exercises'][number];

/** One thing the coach changed for a student, against the program. */
export type Adjustment =
  | { kind: 'changed'; planned: DocExercise; base: DocExercise }
  | { kind: 'replaced'; planned: DocExercise; base: DocExercise }
  | { kind: 'added'; planned: DocExercise }
  | { kind: 'removed'; base: DocExercise }
  | { kind: 'reordered'; dayName: string };

/** What decides whether two planned exercises are the same plan. */
export function planSignature(e: DocExercise): string {
  return JSON.stringify([
    e.exerciseId,
    e.repsMode,
    e.plannedSets.map((s) => [s.reps, s.durationSeconds ?? null, s.weightKg ?? null]),
    e.restSeconds ?? null,
    e.groupId ?? null,
  ]);
}

/** Every planned exercise of the program by id, across its weeks and days. */
export function exercisesById(doc: ProgramDoc): Map<string, DocExercise> {
  return new Map(
    doc.weeks.flatMap((w) => w.days.flatMap((d) => d.exercises)).map((e) => [e.id, e] as const),
  );
}

/** The adjustments of `adjusted` against `base`, day by day (days are matched by id). */
export function listAdjustments(base: ProgramDoc, adjusted: ProgramDoc): Adjustment[] {
  const out: Adjustment[] = [];
  const adjustedDays = new Map(adjusted.weeks.flatMap((w) => w.days).map((d) => [d.id, d]));
  for (const baseDay of base.weeks.flatMap((w) => w.days)) {
    const day = adjustedDays.get(baseDay.id);
    if (!day) continue;
    const before = new Map(baseDay.exercises.map((e) => [e.id, e]));
    const after = new Map(day.exercises.map((e) => [e.id, e]));
    const removed = baseDay.exercises.filter((e) => !after.has(e.id));
    const added = day.exercises.filter((e) => !before.has(e.id));
    const pairs = Math.min(removed.length, added.length);
    for (let i = 0; i < pairs; i++) {
      out.push({ kind: 'replaced', planned: added[i]!, base: removed[i]! });
    }
    for (const e of removed.slice(pairs)) out.push({ kind: 'removed', base: e });
    for (const e of added.slice(pairs)) out.push({ kind: 'added', planned: e });
    for (const e of day.exercises) {
      const was = before.get(e.id);
      if (was && planSignature(was) !== planSignature(e)) {
        out.push({ kind: 'changed', planned: e, base: was });
      }
    }
    const common = (list: DocExercise[], other: Map<string, DocExercise>) =>
      list.filter((e) => other.has(e.id)).map((e) => e.id);
    const a = common(baseDay.exercises, after).join('|');
    const b = common(day.exercises, before).join('|');
    if (a !== b) out.push({ kind: 'reordered', dayName: day.name });
  }
  return out;
}

/** Lowercases the first letter, for a name in the middle of a sentence. */
function lower(text: string): string {
  return text.charAt(0).toLocaleLowerCase('es') + text.slice(1);
}

/** The load shared by every set of an exercise, as «100 kg», or null. */
function uniformLoad(e: DocExercise, unit: WeightUnit): string | null {
  const weights = e.plannedSets.map((s) => s.weightKg);
  const first = weights[0];
  if (first === undefined || first <= 0 || !weights.every((w) => w === first)) return null;
  return `${formatNumber(kgToUnit(first, unit))} ${unit}`;
}

/**
 * The line under a student's name in AssignReview (design/P6 board 3): the first adjustment in words
 * and how many there are («Sentadilla 100 kg · 3 ajustes»), or «Igual al programa».
 */
export function describeAdjustments(
  adjustments: readonly Adjustment[],
  nameOf: (exerciseId: string) => string,
  unit: WeightUnit,
): { count: number; text: string } {
  const first = adjustments[0];
  if (!first) return { count: 0, text: 'Igual al programa' };
  let lead: string;
  switch (first.kind) {
    case 'changed': {
      const load = uniformLoad(first.planned, unit);
      lead = `${nameOf(first.planned.exerciseId)}${load ? ` ${load}` : ''}`;
      break;
    }
    case 'replaced':
      lead = `${nameOf(first.planned.exerciseId)} en lugar de ${lower(nameOf(first.base.exerciseId))}`;
      break;
    case 'added':
      lead = `Suma ${lower(nameOf(first.planned.exerciseId))}`;
      break;
    case 'removed':
      lead = `Sin ${lower(nameOf(first.base.exerciseId))}`;
      break;
    case 'reordered':
      lead = `Otro orden en ${first.dayName}`;
      break;
  }
  const count = adjustments.length;
  return { count, text: `${lead} · ${count} ${count === 1 ? 'ajuste' : 'ajustes'}` };
}
