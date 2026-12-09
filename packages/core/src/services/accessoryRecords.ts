import type { ID, PersonalRecord, WorkoutDigestBests, WorkoutSet } from '../contracts';
import { maxE1rmOf, maxWeightOf, timeRecordOf, timedSetsOf, timedSetsOfFront } from './stats';

/** V2: bests of one accessory combination of an earlier session known only from its digest. */
export interface DigestCombination {
  accessoryIds: ID[];
  bests: WorkoutDigestBests;
}

/** The accessory ids of a set, sorted by id: the key of its combination ([] = no accessories). */
export function combinationOf(set: WorkoutSet): ID[] {
  return [...(set.accessoryIds ?? [])].sort();
}

const keyOf = (ids: ID[]): string => ids.join('|');

/**
 * Records by combination of accessories (S9 AC-4b). Every set of `current` competes with the
 * `previous` completed sets that used exactly the same accessories. A combination that has no
 * earlier set reports nothing (like the absolute record without history), and neither does a set
 * that already is an absolute record of that type (the absolute one is reported instead): a set
 * beats the absolute record when it beats every earlier set, whatever their accessories.
 */
export function combinationRecords(options: {
  exerciseId: ID;
  exerciseName: string;
  timed: boolean;
  usesLoad: boolean;
  /** The workout's sets (only completed ones count). */
  current: WorkoutSet[];
  /** Earlier completed sets of the exercise, any accessories. */
  previous: WorkoutSet[];
  /** V2: earlier sessions only in the account, as their bests per combination. */
  previousDigest?: DigestCombination[];
}): PersonalRecord[] {
  const { exerciseId, exerciseName, timed, usesLoad, current, previous } = options;
  const digest = options.previousDigest ?? [];
  const digestMax = (list: DigestCombination[], pick: (b: WorkoutDigestBests) => number): number =>
    list.reduce((m, d) => Math.max(m, pick(d.bests)), 0);
  const groups = new Map<string, { ids: ID[]; sets: WorkoutSet[] }>();
  for (const set of current) {
    const ids = combinationOf(set);
    const group = groups.get(keyOf(ids)) ?? { ids, sets: [] };
    group.sets.push(set);
    groups.set(keyOf(ids), group);
  }
  const records: PersonalRecord[] = [];
  for (const [key, group] of groups) {
    const before = previous.filter((s) => keyOf(combinationOf(s)) === key);
    const digestBefore = digest.filter((d) => keyOf(d.accessoryIds) === key);
    if (before.length === 0 && digestBefore.length === 0) continue;
    if (timed) {
      const result = timeRecordOf(
        group.sets,
        before,
        usesLoad,
        digestBefore.flatMap((d) => d.bests.timedFront),
      );
      if (!result) continue;
      const weightKg = result.record.weightKg ?? 0;
      const absolute = ![
        ...timedSetsOf(previous, usesLoad),
        ...timedSetsOfFront(
          digest.flatMap((d) => d.bests.timedFront),
          usesLoad,
        ),
      ].some((e) => e.weightKg >= weightKg && e.durationSeconds >= result.record.durationSeconds);
      if (absolute) continue;
      records.push({
        exerciseId,
        exerciseName,
        type: 'time',
        valueKg: weightKg,
        durationSeconds: result.record.durationSeconds,
        previousTime: result.previous,
        accessoryIds: group.ids,
      });
      continue;
    }
    const checks = [
      {
        type: 'weight' as const,
        now: maxWeightOf(group.sets),
        before: Math.max(
          maxWeightOf(before),
          digestMax(digestBefore, (b) => b.maxWeightKg),
        ),
        absoluteBefore: Math.max(
          maxWeightOf(previous),
          digestMax(digest, (b) => b.maxWeightKg),
        ),
      },
      {
        type: 'e1rm' as const,
        now: maxE1rmOf(group.sets),
        before: Math.max(
          maxE1rmOf(before),
          digestMax(digestBefore, (b) => b.maxE1rmKg),
        ),
        absoluteBefore: Math.max(
          maxE1rmOf(previous),
          digestMax(digest, (b) => b.maxE1rmKg),
        ),
      },
    ];
    for (const c of checks) {
      if (c.now > c.before && !(c.now > c.absoluteBefore)) {
        records.push({
          exerciseId,
          exerciseName,
          type: c.type,
          valueKg: c.now,
          previousKg: c.before,
          accessoryIds: group.ids,
        });
      }
    }
  }
  return records;
}

/** The completed set behind a "best set" summary value (first one with those numbers). */
export function setBehind(
  sets: WorkoutSet[],
  best: { weightKg?: number; reps?: number; durationSeconds?: number },
): WorkoutSet | undefined {
  return sets.find(
    (s) =>
      s.completed &&
      (best.reps === undefined || s.reps === best.reps) &&
      (best.durationSeconds === undefined || s.durationSeconds === best.durationSeconds) &&
      (best.weightKg === undefined || (s.weightKg ?? 0) === best.weightKg),
  );
}
