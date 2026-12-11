import {
  ACCESSORY_SEED_KEYS,
  DEFAULT_SETTINGS,
  EQUIPMENT,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  MAX_GROUP_SIZE,
  MAX_REST_SECONDS,
  MIN_GROUP_SIZE,
  MOVEMENT_PATTERNS,
  REST_STEP_SECONDS,
  MUSCLE_GROUPS,
  PLAN_CHANGE_DECISIONS,
  REST_NOTIFICATION_STATES,
  SET_DURATION_MAX_SECONDS,
  TRACKING_TYPES,
  WORKOUT_ITEM_ORIGINS,
  WORKOUT_KINDS,
  ValidationError,
  type Accessory,
  type AccessorySeedKey,
  type DataSnapshot,
  type Exercise,
  type ExerciseAccessory,
  type ExportPayload,
  type MovementPattern,
  type ImportResult,
  type PlanGroupSnapshotItem,
  type PlanSnapshotItem,
  type PlannedGroup,
  type Settings,
  type TrackingType,
  type WorkoutGroup,
  type WorkoutSet,
  type WorkoutSetAccessory,
} from '../contracts';
import { buildSeedExercises } from '../memory';
import { completeWeeks, type WeeksSnapshot } from '../weeks';
import { assertRestSeconds, normalizePlan } from '../plan';
import { accessoryNameKey, assertSetRepsList, normalizeNotes, normalizeSecondary } from '../rules';
import { ACCESSORY_SEED, buildSeedAccessories, seedMovementPattern } from '../seed';
import { migrateExportPayload } from './exportMigrations';

type Row = Record<string, unknown>;

/** A row that is left out of the import (reported in `ImportResult.skipped`), not an abort. */
class SkippedRow extends Error {}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Field readers bound to one row, producing messages like `workouts[3].startedAt: ...`. */
class RowReader {
  constructor(
    private readonly row: Row,
    private readonly where: string,
  ) {}

  private fail(field: string, why: string): never {
    throw new ValidationError(`${this.where}.${field}: ${why}`);
  }

  raw(field: string): unknown {
    const v = this.row[field];
    return v === null ? undefined : v;
  }

  string(field: string, opts: { allowEmpty?: boolean } = {}): string {
    const v = this.raw(field);
    if (typeof v !== 'string' || (!opts.allowEmpty && v.trim() === '')) {
      this.fail(field, opts.allowEmpty ? 'must be a string' : 'must be a non-empty string');
    }
    return v;
  }

  optString(field: string): string | undefined {
    return this.raw(field) === undefined ? undefined : this.string(field, { allowEmpty: true });
  }

  optBool(field: string): boolean | undefined {
    return this.raw(field) === undefined ? undefined : this.bool(field);
  }

  /** Runs `read` and prefixes a ValidationError with the field path. */
  nested<T>(field: string, read: (value: unknown) => T): T {
    try {
      return read(this.raw(field));
    } catch (error) {
      if (error instanceof ValidationError) this.fail(field, error.message);
      throw error;
    }
  }

  bool(field: string): boolean {
    const v = this.raw(field);
    if (typeof v !== 'boolean') this.fail(field, 'must be a boolean');
    return v;
  }

  iso(field: string): string {
    const v = this.raw(field);
    if (typeof v !== 'string' || !ISO_RE.test(v) || Number.isNaN(Date.parse(v))) {
      this.fail(field, 'must be an ISO 8601 date string');
    }
    return v;
  }

  optIso(field: string): string | undefined {
    return this.raw(field) === undefined ? undefined : this.iso(field);
  }

  int(field: string, min: number): number {
    const v = this.raw(field);
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min) {
      this.fail(field, `must be an integer >= ${min}`);
    }
    return v;
  }

  optInt(field: string, min: number): number | undefined {
    return this.raw(field) === undefined ? undefined : this.int(field, min);
  }

  optNumber(field: string, min: number): number | undefined {
    const v = this.raw(field);
    if (v === undefined) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
      this.fail(field, `must be a number >= ${min}`);
    }
    return v;
  }

  oneOf<T extends string>(field: string, allowed: readonly T[]): T {
    const v = this.raw(field);
    if (typeof v !== 'string' || !allowed.includes(v as T)) {
      this.fail(field, `must be one of ${allowed.join(', ')}`);
    }
    return v as T;
  }

  optOneOf<T extends string>(field: string, allowed: readonly T[]): T | undefined {
    return this.raw(field) === undefined ? undefined : this.oneOf(field, allowed);
  }
}

/** Drops keys whose value is undefined so optional fields stay truly absent. */
function clean<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Validates every row of one table and returns cleaned copies (unknown keys dropped, `null`
 * turned into absent). Also rejects duplicate ids.
 */
function readTable<T extends { id: string }>(
  data: Row,
  table: string,
  read: (r: RowReader, index: number) => T,
  skipped: string[] = [],
): T[] {
  const rows = data[table];
  if (!Array.isArray(rows)) throw new ValidationError(`data.${table}: must be an array`);
  const seen = new Set<string>();
  const result: T[] = [];
  rows.forEach((raw: unknown, index) => {
    const where = `${table}[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`${where}: must be an object`);
    }
    const reader = new RowReader(raw as Row, where);
    let entity: T;
    try {
      entity = clean(read(reader, index));
    } catch (error) {
      if (error instanceof SkippedRow) {
        skipped.push(`${where}: ${error.message}`);
        return;
      }
      throw error;
    }
    if (seen.has(entity.id)) throw new ValidationError(`${where}.id: duplicate id "${entity.id}"`);
    seen.add(entity.id);
    result.push(entity);
  });
  return result;
}

function requireRef(ids: Set<string>, id: string, where: string, field: string, target: string) {
  if (!ids.has(id)) {
    throw new ValidationError(`${where}.${field}: references missing ${target} "${id}"`);
  }
}

function readPlanSnapshot(value: unknown): PlanSnapshotItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ValidationError('must be an array');
  return value.map((raw: unknown, i) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`[${i}]: must be an object`);
    }
    const r = new RowReader(raw as Row, `[${i}]`);
    return {
      plannedExerciseId: r.string('plannedExerciseId'),
      exerciseId: r.string('exerciseId'),
      order: r.int('order', 0),
      sets: r.int('sets', 0),
    };
  });
}

function readPlanGroupsSnapshot(value: unknown): PlanGroupSnapshotItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ValidationError('must be an array');
  return value.map((raw: unknown, i) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`[${i}]: must be an object`);
    }
    const r = new RowReader(raw as Row, `[${i}]`);
    const memberIds = r.raw('memberIds');
    if (!Array.isArray(memberIds) || memberIds.some((id) => typeof id !== 'string')) {
      throw new ValidationError(`[${i}].memberIds: must be an array of strings`);
    }
    return {
      plannedGroupId: r.string('plannedGroupId'),
      memberIds: memberIds as string[],
      restBetweenExercisesSeconds: r.int('restBetweenExercisesSeconds', 0),
      restBetweenRoundsSeconds: r.int('restBetweenRoundsSeconds', 0),
    };
  });
}

/** Group rests as stored: whole seconds, 0..MAX_REST_SECONDS in REST_STEP_SECONDS steps. */
function readGroupRest(r: RowReader, field: string): number {
  const v = r.raw(field);
  try {
    return assertRestSeconds(v) ?? r.int(field, 0);
  } catch {
    throw new SkippedRow(
      `${field} must be 0..${MAX_REST_SECONDS} in steps of ${REST_STEP_SECONDS}`,
    );
  }
}

interface GroupedItem {
  id: string;
  groupId?: string;
  order: number;
}

/**
 * S8 §5: a group must exist, have 2..MAX_GROUP_SIZE members of its own day/workout and its members
 * must be contiguous. Anything else is ungrouped and reported (never an abort): the members lose
 * their `groupId` and the group row is dropped. Deleted groups (tombstones) are kept when their
 * parent is still there; nobody references them.
 */
function sanitizeGroups<G extends { id: string; deletedAt?: string }, I extends GroupedItem>(
  options: {
    kind: 'planned' | 'workout';
    groups: G[];
    items: I[];
    parentOfGroup: (g: G) => string;
    parentOfItem: (i: I) => string;
    parents: Set<string>;
    itemTable: string;
  },
  skipped: string[],
): { groups: G[]; items: I[] } {
  const { groups, items, parentOfGroup, parentOfItem, parents } = options;
  const byGroup = new Map<string, I[]>();
  for (const item of items) {
    if (item.groupId !== undefined) {
      byGroup.set(item.groupId, [...(byGroup.get(item.groupId) ?? []), item]);
    }
  }
  const ordered = new Map<string, I[]>();
  for (const item of items) {
    const parent = parentOfItem(item);
    ordered.set(parent, [...(ordered.get(parent) ?? []), item]);
  }
  for (const list of ordered.values()) list.sort((a, b) => a.order - b.order);

  const kept: G[] = [];
  const ungroup = new Set<string>();
  const known = new Set<string>();
  groups.forEach((group, index) => {
    known.add(group.id);
    const where = `${options.kind}Groups[${index}]`;
    const parent = parentOfGroup(group);
    const members = byGroup.get(group.id) ?? [];
    if (group.deletedAt !== undefined) {
      // A tombstone is kept for sync, but nothing may still point at it.
      for (const m of members) ungroup.add(m.id);
      if (parents.has(parent)) kept.push(group);
      return;
    }
    let problem: string | undefined;
    if (!parents.has(parent))
      problem = `its ${options.kind === 'planned' ? 'day' : 'workout'} does not exist`;
    else if (members.length < MIN_GROUP_SIZE) problem = 'it has fewer than 2 members';
    else if (members.length > MAX_GROUP_SIZE)
      problem = `it has more than ${MAX_GROUP_SIZE} members`;
    else if (members.some((m) => parentOfItem(m) !== parent)) {
      problem = 'its members belong to another day or workout';
    } else {
      const siblings = ordered.get(parent) ?? [];
      const at = members.map((m) => siblings.indexOf(m)).sort((a, b) => a - b);
      if (at.some((p, i) => i > 0 && p !== (at[i - 1] ?? 0) + 1)) {
        problem = 'its members are not contiguous';
      }
    }
    if (problem) {
      skipped.push(`${where}: group ungrouped, ${problem}`);
      for (const m of members) ungroup.add(m.id);
      return;
    }
    kept.push(group);
  });

  const cleanItems = items.map((item) => {
    if (item.groupId === undefined) return item;
    if (!known.has(item.groupId)) {
      skipped.push(`${options.itemTable}: exercise ${item.id} ungrouped, its group does not exist`);
      return clean({ ...item, groupId: undefined });
    }
    return ungroup.has(item.id) ? clean({ ...item, groupId: undefined }) : item;
  });
  return { groups: kept, items: cleanItems };
}

/** Renumbers `setIndex` 0..n-1 per workout exercise following the current index order. */
function closeSetIndexGaps(sets: WorkoutSet[]): WorkoutSet[] {
  const indexes = new Map<string, number[]>();
  for (const s of sets) {
    indexes.set(s.workoutExerciseId, [...(indexes.get(s.workoutExerciseId) ?? []), s.setIndex]);
  }
  return sets.map((s) => {
    const setIndex = [...(indexes.get(s.workoutExerciseId) ?? [])]
      .sort((a, b) => a - b)
      .indexOf(s.setIndex);
    return setIndex === s.setIndex || setIndex < 0 ? s : { ...s, setIndex };
  });
}

/** `plannedSetDurations` of a workout snapshot: whole seconds. */
function readDurationList(value: unknown): number[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.some(
      (v) => typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > SET_DURATION_MAX_SECONDS,
    )
  ) {
    throw new ValidationError(
      `must be an array of integers between 1 and ${SET_DURATION_MAX_SECONDS}`,
    );
  }
  return value as number[];
}

/** A set's seconds; one out of 1..3600 (or not an integer) skips the row instead of aborting. */
function readSetDuration(r: RowReader): number | undefined {
  const v = r.raw('durationSeconds');
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > SET_DURATION_MAX_SECONDS) {
    throw new SkippedRow(
      `durationSeconds must be an integer between 1 and ${SET_DURATION_MAX_SECONDS}`,
    );
  }
  return v;
}

function readPatterns(value: unknown): MovementPattern[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some((v) => !MOVEMENT_PATTERNS.includes(v as MovementPattern))
  ) {
    throw new ValidationError(`must be an array of ${MOVEMENT_PATTERNS.join(', ')}`);
  }
  return [...new Set(value as MovementPattern[])];
}

/**
 * S9 §5: an accessory is matched by seedKey and, without one, by name without case, so importing
 * never duplicates one. The catalog ones the file lacks are added back. Returns the accessories
 * and where every merged one went (its links are remapped).
 */
function dedupeAccessories(
  rows: Accessory[],
  seedCreatedAt: string,
  skipped: string[],
): { accessories: Accessory[]; remap: Map<string, string> } {
  const remap = new Map<string, string>();
  const catalogByName = new Map(ACCESSORY_SEED.map((item) => [accessoryNameKey(item.name), item]));
  const bySeedKey = new Map<AccessorySeedKey, Accessory>();
  const byName = new Map<string, Accessory>();
  const kept: Accessory[] = [];
  const merge = (row: Accessory, into: Accessory, why: string): void => {
    remap.set(row.id, into.id);
    skipped.push(`accessories: "${row.name}" merged into "${into.name}" (${why})`);
  };

  for (const row of rows) {
    if (row.seedKey === undefined) continue;
    const same = bySeedKey.get(row.seedKey);
    if (same) {
      merge(row, same, `same seedKey ${row.seedKey}`);
      continue;
    }
    const catalog = { ...row, isCustom: false };
    bySeedKey.set(row.seedKey, catalog);
    kept.push(catalog);
  }
  for (const row of rows) {
    if (row.seedKey !== undefined) continue;
    if (row.deletedAt !== undefined) {
      kept.push(row); // a tombstone: nothing to match, its sets keep the name
      continue;
    }
    const key = accessoryNameKey(row.name);
    const catalog = catalogByName.get(key);
    const same = (catalog && bySeedKey.get(catalog.key)) ?? byName.get(key);
    if (same) {
      merge(row, same, 'same name');
      continue;
    }
    if (catalog) {
      const adopted: Accessory = {
        ...row,
        seedKey: catalog.key,
        isCustom: false,
        defaultPatterns: [...catalog.defaultPatterns],
      };
      bySeedKey.set(catalog.key, adopted);
      kept.push(adopted);
      continue;
    }
    byName.set(key, row);
    kept.push(row);
  }
  for (const seed of buildSeedAccessories(seedCreatedAt)) {
    if (seed.seedKey !== undefined && !bySeedKey.has(seed.seedKey)) kept.push(seed);
  }
  const accessories = kept
    .map((a, index) => ({ a, index }))
    .sort((x, y) => x.a.order - y.a.order || x.index - y.index)
    .map(({ a }, order) => (a.order === order ? a : { ...a, order }));
  return { accessories, remap };
}

/** Rows without an `id` (composite keys): validated one by one, a duplicate key is kept once. */
function readLinks<T extends object>(
  data: Row,
  table: string,
  keyOf: (link: T) => string,
  read: (r: RowReader) => T,
): T[] {
  const rows = data[table] ?? [];
  if (!Array.isArray(rows)) throw new ValidationError(`data.${table}: must be an array`);
  const seen = new Set<string>();
  const result: T[] = [];
  rows.forEach((raw: unknown, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`${table}[${index}]: must be an object`);
    }
    const link = clean(read(new RowReader(raw as Row, `${table}[${index}]`)));
    const key = keyOf(link);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(link);
  });
  return result;
}

function readSettings(raw: unknown): Settings {
  if (raw === undefined || raw === null) return { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('data.settings: must be an object');
  }
  const r = new RowReader(raw as Row, 'settings');
  return {
    unit: r.optOneOf('unit', ['kg', 'lb'] as const) ?? DEFAULT_SETTINGS.unit,
    restTimerEnabled:
      (raw as Row).restTimerEnabled === undefined
        ? DEFAULT_SETTINGS.restTimerEnabled
        : r.bool('restTimerEnabled'),
    restNotifications:
      r.optOneOf('restNotifications', REST_NOTIFICATION_STATES) ??
      DEFAULT_SETTINGS.restNotifications,
    accessoriesEnabled:
      (raw as Row).accessoriesEnabled === undefined
        ? DEFAULT_SETTINGS.accessoriesEnabled
        : r.bool('accessoriesEnabled'),
    coachMode:
      (raw as Row).coachMode === undefined ? DEFAULT_SETTINGS.coachMode : r.bool('coachMode'),
    // Per-device: importAllData puts back the device's own value.
    hintsSeen: { ...DEFAULT_SETTINGS.hintsSeen },
  };
}

export interface ValidateOptions {
  /** createdAt given to catalog exercises re-added because the payload lacks them. */
  seedCreatedAt: string;
}

/**
 * Validates the `data` section row by row and checks referential integrity. Returns a clean
 * snapshot, or throws a ValidationError naming the table and row index. Nothing is written here.
 *
 * - `workouts.routineId` / `dayId` pointing to missing rows are dropped (the routine may have
 *   been deleted before exporting).
 * - Catalog exercises (`seed-<key>`) absent from the payload are re-added, so a backup that
 *   predates a catalog update (or was hand-trimmed) never leaves the user without the catalog.
 */
export function validateSnapshot(rawData: unknown, options: ValidateOptions): DataSnapshot {
  return validateSnapshotWithSkipped(rawData, options).snapshot;
}

/**
 * Like `validateSnapshot`, and also returns the rows that were left out instead of aborting
 * (S7 §4): sets that do not fit their exercise's tracking type or whose duration is out of range.
 */
export function validateSnapshotWithSkipped(
  rawData: unknown,
  options: ValidateOptions,
): { snapshot: WeeksSnapshot; skipped: string[] } {
  const skipped: string[] = [];
  if (typeof rawData !== 'object' || rawData === null || Array.isArray(rawData)) {
    throw new ValidationError('data: must be an object');
  }
  const data = rawData as Row;

  const exercises = readTable<Exercise>(data, 'exercises', (r) => {
    const muscleGroup = r.oneOf('muscleGroup', MUSCLE_GROUPS);
    const trackingType = r.optOneOf('trackingType', TRACKING_TYPES) ?? 'reps';
    const id = r.string('id');
    const isCustom = r.bool('isCustom');
    return {
      id,
      name: r.string('name'),
      muscleGroup,
      secondaryMuscleGroups: r.nested('secondaryMuscleGroups', (v) =>
        normalizeSecondary(v, muscleGroup),
      ),
      equipment: r.optOneOf('equipment', EQUIPMENT),
      notes: r.optString('notes'),
      trackingType,
      // Only "time" exercises can add a weight; false is the same as absent.
      usesLoad: trackingType === 'time' && r.optBool('usesLoad') === true ? true : undefined,
      movementPattern:
        r.optOneOf('movementPattern', MOVEMENT_PATTERNS) ??
        (!isCustom && id.startsWith('seed-')
          ? seedMovementPattern(id.slice('seed-'.length))
          : 'isolation'),
      accessoriesChosen: r.optBool('accessoriesChosen') === true ? true : undefined,
      isCustom,
      archived: r.optBool('archived'),
      createdAt: r.iso('createdAt'),
      updatedAt: r.iso('updatedAt'),
      ownerId: r.string('ownerId'),
      createdBy: r.string('createdBy'),
      // v9: a coach's exercise copied to the catalog (undefined = the owner).
      authorId: r.optString('authorId'),
    };
  });
  const present = new Set(exercises.map((e) => e.id));
  for (const seed of buildSeedExercises(options.seedCreatedAt)) {
    if (!present.has(seed.id)) exercises.push(seed);
  }
  const exerciseIds = new Set(exercises.map((e) => e.id));
  const trackingOf = new Map<string, TrackingType>(exercises.map((e) => [e.id, e.trackingType]));

  const routines = readTable(data, 'routines', (r) => ({
    id: r.string('id'),
    name: r.string('name'),
    isActive: r.bool('isActive'),
    archived: r.bool('archived'),
    createdAt: r.iso('createdAt'),
    updatedAt: r.iso('updatedAt'),
    ownerId: r.string('ownerId'),
    createdBy: r.string('createdBy'),
    // v8: files before it have none, so the author is the owner.
    authorId: r.optString('authorId') ?? r.string('ownerId'),
    // v9: the coach's name on an assigned program.
    authorName: r.optString('authorName'),
  }));
  routines.forEach((routine, i) => {
    if (routine.isActive && routine.archived) {
      throw new ValidationError(`routines[${i}]: an archived routine cannot be active`);
    }
  });
  if (routines.filter((r) => r.isActive).length > 1) {
    throw new ValidationError('routines: more than one active routine');
  }
  const routineIds = new Set(routines.map((r) => r.id));

  const routineWeeks = readTable({ routineWeeks: [], ...data }, 'routineWeeks', (r, i) => {
    const week = {
      id: r.string('id'),
      routineId: r.string('routineId'),
      order: r.int('order', 0),
      name: r.optString('name'),
    };
    requireRef(routineIds, week.routineId, `routineWeeks[${i}]`, 'routineId', 'routine');
    return week;
  });

  const routineDays = readTable(data, 'routineDays', (r, i) => {
    const day = {
      id: r.string('id'),
      routineId: r.string('routineId'),
      weekId: r.optString('weekId'),
      name: r.string('name'),
      order: r.int('order', 0),
    };
    requireRef(routineIds, day.routineId, `routineDays[${i}]`, 'routineId', 'routine');
    return day;
  });
  const dayIds = new Set(routineDays.map((d) => d.id));

  const plannedExercises = readTable(data, 'plannedExercises', (r, i) => {
    const exerciseId = r.string('exerciseId');
    const p = {
      id: r.string('id'),
      dayId: r.string('dayId'),
      exerciseId,
      groupId: r.optString('groupId'),
      order: r.int('order', 0),
      ...r.nested('plannedSets', () =>
        normalizePlan(
          { repsMode: r.raw('repsMode'), plannedSets: r.raw('plannedSets') },
          trackingOf.get(exerciseId),
        ),
      ),
      restSeconds: r.nested('restSeconds', () => assertRestSeconds(r.raw('restSeconds'))),
      // v7: planned notes live in Exercise.notes; they are never stored again.
    };
    requireRef(dayIds, p.dayId, `plannedExercises[${i}]`, 'dayId', 'routine day');
    requireRef(exerciseIds, p.exerciseId, `plannedExercises[${i}]`, 'exerciseId', 'exercise');
    return p;
  });

  const plannedGroupRows = readTable(
    { plannedGroups: data.plannedGroups ?? [] },
    'plannedGroups',
    (r) => ({
      id: r.string('id'),
      dayId: r.string('dayId'),
      restBetweenExercisesSeconds: readGroupRest(r, 'restBetweenExercisesSeconds'),
      restBetweenRoundsSeconds: readGroupRest(r, 'restBetweenRoundsSeconds'),
      createdAt: r.iso('createdAt'),
      updatedAt: r.iso('updatedAt'),
      deletedAt: r.optIso('deletedAt'),
    }),
    skipped,
  );
  const plannedGrouped = sanitizeGroups<PlannedGroup, (typeof plannedExercises)[number]>(
    {
      kind: 'planned',
      groups: plannedGroupRows,
      items: plannedExercises,
      parentOfGroup: (g) => g.dayId,
      parentOfItem: (p) => p.dayId,
      parents: dayIds,
      itemTable: 'plannedExercises',
    },
    skipped,
  );

  const workouts = readTable(data, 'workouts', (r) => {
    const routineId = r.optString('routineId');
    const dayId = r.optString('dayId');
    return {
      id: r.string('id'),
      kind: r.oneOf('kind', WORKOUT_KINDS),
      // Dangling links are dropped: the workout keeps its name.
      routineId: routineId !== undefined && routineIds.has(routineId) ? routineId : undefined,
      dayId: dayId !== undefined && dayIds.has(dayId) ? dayId : undefined,
      name: r.string('name', { allowEmpty: true }),
      startedAt: r.iso('startedAt'),
      finishedAt: r.optIso('finishedAt'),
      notes: r.optString('notes'),
      planSnapshot: r.nested('planSnapshot', readPlanSnapshot),
      planGroupsSnapshot: r.nested('planGroupsSnapshot', readPlanGroupsSnapshot),
      planChangeDecision: r.optOneOf('planChangeDecision', PLAN_CHANGE_DECISIONS),
      accessoriesTracked: r.optBool('accessoriesTracked') === true ? true : undefined,
      deletedAt: r.optIso('deletedAt'),
      ownerId: r.string('ownerId'),
      createdBy: r.string('createdBy'),
    };
  });
  const workoutIds = new Set(workouts.map((w) => w.id));

  const workoutExercises = readTable(data, 'workoutExercises', (r, i) => {
    const we = {
      id: r.string('id'),
      workoutId: r.string('workoutId'),
      exerciseId: r.string('exerciseId'),
      groupId: r.optString('groupId'),
      order: r.int('order', 0),
      origin: r.oneOf('origin', WORKOUT_ITEM_ORIGINS),
      plannedExerciseId: r.optString('plannedExerciseId'),
      plannedSets: r.int('plannedSets', 0),
      plannedReps: r.string('plannedReps', { allowEmpty: true }),
      plannedSetReps: r.nested('plannedSetReps', assertSetRepsList),
      plannedSetDurations: r.nested('plannedSetDurations', readDurationList),
      restSeconds: r.optInt('restSeconds', 0),
      notes: r.optString('notes'),
      note: normalizeNotes(r.optString('note')),
      skipped: r.bool('skipped'),
    };
    requireRef(workoutIds, we.workoutId, `workoutExercises[${i}]`, 'workoutId', 'workout');
    requireRef(exerciseIds, we.exerciseId, `workoutExercises[${i}]`, 'exerciseId', 'exercise');
    return we;
  });
  const workoutGroupRows = readTable(
    { workoutGroups: data.workoutGroups ?? [] },
    'workoutGroups',
    (r) => ({
      id: r.string('id'),
      workoutId: r.string('workoutId'),
      plannedGroupId: r.optString('plannedGroupId'),
      restBetweenExercisesSeconds: readGroupRest(r, 'restBetweenExercisesSeconds'),
      restBetweenRoundsSeconds: readGroupRest(r, 'restBetweenRoundsSeconds'),
      createdAt: r.iso('createdAt'),
      updatedAt: r.iso('updatedAt'),
      deletedAt: r.optIso('deletedAt'),
    }),
    skipped,
  );
  const workoutGrouped = sanitizeGroups<WorkoutGroup, (typeof workoutExercises)[number]>(
    {
      kind: 'workout',
      groups: workoutGroupRows,
      items: workoutExercises,
      parentOfGroup: (g) => g.workoutId,
      parentOfItem: (e) => e.workoutId,
      parents: workoutIds,
      itemTable: 'workoutExercises',
    },
    skipped,
  );
  const workoutExerciseIds = new Set(workoutExercises.map((w) => w.id));
  const exerciseOfWorkoutExercise = new Map(workoutExercises.map((w) => [w.id, w.exerciseId]));

  const rowCount = Array.isArray(data.workoutSets) ? data.workoutSets.length : 0;
  const setRows = readTable(
    data,
    'workoutSets',
    (r, i) => {
      const s: WorkoutSet = {
        id: r.string('id'),
        workoutExerciseId: r.string('workoutExerciseId'),
        setIndex: r.int('setIndex', 0),
        source: r.oneOf('source', WORKOUT_ITEM_ORIGINS),
        weightKg: r.optNumber('weightKg', 0),
        reps: r.optInt('reps', 0),
        durationSeconds: readSetDuration(r),
        completed: r.bool('completed'),
        completedAt: r.optIso('completedAt'),
      };
      requireRef(
        workoutExerciseIds,
        s.workoutExerciseId,
        `workoutSets[${i}]`,
        'workoutExerciseId',
        'workout exercise',
      );
      const type = trackingOf.get(exerciseOfWorkoutExercise.get(s.workoutExerciseId) ?? '');
      if (type === 'time') {
        if (s.reps !== undefined) throw new SkippedRow('a timed set cannot have reps');
        if (s.completed && s.durationSeconds === undefined) {
          throw new SkippedRow('a completed timed set needs durationSeconds');
        }
      } else if (s.durationSeconds !== undefined) {
        throw new SkippedRow('a set of a reps exercise cannot have durationSeconds');
      }
      return s;
    },
    skipped,
  );
  // Skipped sets leave holes in setIndex: close them, keeping the file's order of rows.
  const workoutSets = setRows.length === rowCount ? setRows : closeSetIndexGaps(setRows);

  const accessoryRows = readTable<Accessory>(
    { accessories: data.accessories ?? [] },
    'accessories',
    (r) => {
      const seedKey = r.optOneOf('seedKey', ACCESSORY_SEED_KEYS);
      return {
        id: r.string('id'),
        name: r.string('name'),
        seedKey,
        isCustom: seedKey === undefined ? r.bool('isCustom') : false,
        isVisible: r.bool('isVisible'),
        order: r.int('order', 0),
        defaultPatterns: r.nested('defaultPatterns', readPatterns),
        createdAt: r.iso('createdAt'),
        updatedAt: r.iso('updatedAt'),
        deletedAt: r.optIso('deletedAt'),
        ownerId: r.string('ownerId'),
        createdBy: r.string('createdBy'),
      };
    },
  );
  const { accessories, remap } = dedupeAccessories(accessoryRows, options.seedCreatedAt, skipped);
  const accessoryIds = new Set(accessories.map((a) => a.id));
  const setIds = new Set(workoutSets.map((s) => s.id));

  // A link to a missing set or accessory is dropped and reported; two links that end up as the
  // same pair (accessories merged above) are one.
  const linkedSets = new Set<string>();
  const workoutSetAccessories: WorkoutSetAccessory[] = [];
  readLinks<WorkoutSetAccessory>(
    data,
    'workoutSetAccessories',
    (l) => `${l.workoutSetId}|${l.accessoryId}`,
    (r) => ({
      workoutSetId: r.string('workoutSetId'),
      accessoryId: r.string('accessoryId'),
      createdAt: r.iso('createdAt'),
    }),
  ).forEach((link, index) => {
    const where = `workoutSetAccessories[${index}]`;
    const accessoryId = remap.get(link.accessoryId) ?? link.accessoryId;
    if (!setIds.has(link.workoutSetId)) {
      skipped.push(`${where}: link dropped, set ${link.workoutSetId} does not exist`);
    } else if (!accessoryIds.has(accessoryId)) {
      skipped.push(`${where}: link dropped, accessory ${link.accessoryId} does not exist`);
    } else if (!linkedSets.has(`${link.workoutSetId}|${accessoryId}`)) {
      linkedSets.add(`${link.workoutSetId}|${accessoryId}`);
      workoutSetAccessories.push({ ...link, accessoryId });
    }
  });
  const linkedExercises = new Set<string>();
  const exerciseAccessories: ExerciseAccessory[] = [];
  readLinks<ExerciseAccessory>(
    data,
    'exerciseAccessories',
    (l) => `${l.exerciseId}|${l.accessoryId}`,
    (r) => ({
      exerciseId: r.string('exerciseId'),
      accessoryId: r.string('accessoryId'),
      order: r.int('order', 0),
      updatedAt: r.iso('updatedAt'),
    }),
  ).forEach((link, index) => {
    const where = `exerciseAccessories[${index}]`;
    const accessoryId = remap.get(link.accessoryId) ?? link.accessoryId;
    if (!exerciseIds.has(link.exerciseId)) {
      skipped.push(`${where}: link dropped, exercise ${link.exerciseId} does not exist`);
    } else if (!accessoryIds.has(accessoryId)) {
      skipped.push(`${where}: link dropped, accessory ${link.accessoryId} does not exist`);
    } else if (!linkedExercises.has(`${link.exerciseId}|${accessoryId}`)) {
      linkedExercises.add(`${link.exerciseId}|${accessoryId}`);
      exerciseAccessories.push({ ...link, accessoryId });
    }
  });

  // v9: older files have no comments. They hang from a workout the file may not carry (a workout
  // only in the account), so there is no reference to check.
  const workoutComments = readTable({ workoutComments: [], ...data }, 'workoutComments', (r) => ({
    id: r.string('id'),
    workoutId: r.string('workoutId'),
    authorId: r.string('authorId'),
    authorName: r.string('authorName', { allowEmpty: true }),
    text: r.string('text'),
    createdAt: r.iso('createdAt'),
    updatedAt: r.iso('updatedAt'),
    readAt: r.optIso('readAt'),
    deletedAt: r.optIso('deletedAt'),
  }));

  // v8: older files have no weeks (one is made per routine); days always get a week of their routine.
  const weeks = completeWeeks({ routines, routineDays, routineWeeks } as WeeksSnapshot);
  return {
    snapshot: {
      exercises,
      routines,
      routineWeeks: weeks.routineWeeks,
      routineDays: weeks.routineDays,
      plannedExercises: plannedGrouped.items,
      plannedGroups: plannedGrouped.groups,
      workouts,
      workoutExercises: workoutGrouped.items,
      workoutGroups: workoutGrouped.groups,
      workoutSets,
      accessories,
      workoutSetAccessories,
      exerciseAccessories,
      workoutComments,
      settings: readSettings(data.settings),
    },
    skipped,
  };
}

/** Full pipeline: envelope check + version migration + row validation. */
export function parseImportPayload(
  payload: unknown,
  options: ValidateOptions,
): { snapshot: WeeksSnapshot; skipped: string[] } {
  const migrated = migrateExportPayload(payload);
  return validateSnapshotWithSkipped(migrated.data, options);
}

/** Tombstones (soft-deleted workouts) stay on the device: the file has neither them nor their rows. */
export function withoutDeletedWorkouts(data: DataSnapshot): DataSnapshot {
  // A workout only in the account has no rows on the phone: it stays out of the file (V2).
  const workouts = data.workouts.filter(
    (w) => w.deletedAt === undefined && w.onlyInAccount !== true,
  );
  const workoutIds = new Set(workouts.map((w) => w.id));
  const workoutExercises = data.workoutExercises.filter((e) => workoutIds.has(e.workoutId));
  const exerciseIds = new Set(workoutExercises.map((e) => e.id));
  const workoutSets = data.workoutSets.filter((s) => exerciseIds.has(s.workoutExerciseId));
  const workoutGroups = data.workoutGroups.filter((g) => workoutIds.has(g.workoutId));
  // Tombstones of deleted days stay on the device too: the file has no day for them.
  const dayIds = new Set(data.routineDays.map((d) => d.id));
  const plannedGroups = data.plannedGroups.filter((g) => dayIds.has(g.dayId));
  const keptSetIds = new Set(workoutSets.map((s) => s.id));
  const workoutSetAccessories = data.workoutSetAccessories.filter((l) =>
    keptSetIds.has(l.workoutSetId),
  );
  // Comments of a deleted workout go with it; the rest stay (their workout may be only in the account).
  const deletedWorkoutIds = new Set(
    data.workouts.filter((w) => w.deletedAt !== undefined).map((w) => w.id),
  );
  const workoutComments = (data.workoutComments ?? []).filter(
    (c) => !deletedWorkoutIds.has(c.workoutId),
  );
  return {
    ...data,
    workoutComments,
    workouts,
    workoutExercises,
    workoutSets,
    workoutGroups,
    plannedGroups,
    workoutSetAccessories,
  };
}

export function buildExportPayload(
  data: DataSnapshot,
  exportedAt: string,
  appVersion?: string,
): ExportPayload {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt,
    ...(appVersion !== undefined ? { appVersion } : {}),
    // v7: planned notes are exported empty (their text lives in Exercise.notes).
    data: {
      ...data,
      plannedExercises: data.plannedExercises.map(({ notes: _notes, ...rest }) => rest),
    },
  };
}

export function importResultOf(snapshot: DataSnapshot, skipped: string[] = []): ImportResult {
  return {
    exercises: snapshot.exercises.length,
    routines: snapshot.routines.length,
    workouts: snapshot.workouts.length,
    ...(skipped.length > 0 ? { skipped } : {}),
  };
}

/**
 * e.g. "kalk-backup-2026-10-15.json" (the date in the device's local time). Before the Kalk rename
 * it was "gym-app-backup-…"; import reads the content, never the file name, so both still import.
 */
export function exportFileName(date: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `kalk-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
