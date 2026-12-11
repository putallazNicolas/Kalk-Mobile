import {
  EQUIPMENT,
  MAX_PLANNED_SETS,
  MAX_REST_SECONDS,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUPS,
  NAME_MAX_LENGTH,
  EXERCISE_NAME_MAX_LENGTH,
  PLANNED_DURATION_MAX_SECONDS,
  PLANNED_DURATION_MIN_SECONDS,
  type ProgramDayDoc,
  type ProgramDoc,
  type ProgramExerciseDoc,
  type ProgramWeekDoc,
} from '@gym/core';

/** Same shape as the ids of /sync/push. */
const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;
const SEED_RE = /^seed-[A-Za-z0-9_.-]{1,190}$/;
const REST_STEP = 15;
const DURATION_STEP = 5;
const MAX_WEEKS = 52;
const MAX_DAYS = 60;
const MAX_EXERCISES_PER_DAY = 30;
const MAX_GROUPS_PER_DAY = 15;
const MAX_GROUP_SIZE = 6;
const MAX_CUSTOM_EXERCISES = 100;
const MAX_REPS_LENGTH = 20;
/** Sync rows one program writes (routine, weeks, days, groups, planned exercises). */
export const MAX_PROGRAM_ROWS = 600;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

function name(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t === '' || t.length > max ? undefined : t;
}

function parseExercise(raw: unknown): ProgramExerciseDoc | undefined {
  if (!isObj(raw) || !isId(raw.id) || SEED_RE.test(raw.id)) return undefined;
  const n = name(raw.name, EXERCISE_NAME_MAX_LENGTH);
  if (n === undefined || !oneOf(MUSCLE_GROUPS, raw.muscleGroup)) return undefined;
  if (!oneOf(MOVEMENT_PATTERNS, raw.movementPattern)) return undefined;
  if (raw.trackingType !== 'reps' && raw.trackingType !== 'time') return undefined;
  const doc: ProgramExerciseDoc = {
    id: raw.id,
    name: n,
    muscleGroup: raw.muscleGroup,
    trackingType: raw.trackingType,
    movementPattern: raw.movementPattern,
  };
  if (raw.secondaryMuscleGroups !== undefined) {
    if (!Array.isArray(raw.secondaryMuscleGroups)) return undefined;
    const list: string[] = [];
    for (const g of raw.secondaryMuscleGroups) {
      if (!oneOf(MUSCLE_GROUPS, g) || g === raw.muscleGroup) return undefined;
      if (!list.includes(g)) list.push(g);
    }
    if (list.length > 0) doc.secondaryMuscleGroups = list;
  }
  if (raw.equipment !== undefined) {
    if (!oneOf(EQUIPMENT, raw.equipment)) return undefined;
    doc.equipment = raw.equipment;
  }
  if (raw.usesLoad !== undefined) {
    if (typeof raw.usesLoad !== 'boolean') return undefined;
    doc.usesLoad = raw.usesLoad;
  }
  return doc;
}

function parseDay(raw: unknown, custom: ReadonlySet<string>): ProgramDayDoc | undefined {
  if (!isObj(raw) || !isId(raw.id)) return undefined;
  const dayName = name(raw.name, NAME_MAX_LENGTH);
  if (dayName === undefined || !Array.isArray(raw.groups) || !Array.isArray(raw.exercises)) {
    return undefined;
  }
  if (raw.exercises.length > MAX_EXERCISES_PER_DAY || raw.groups.length > MAX_GROUPS_PER_DAY) {
    return undefined;
  }
  const groups: ProgramDayDoc['groups'] = [];
  const groupIds = new Set<string>();
  for (const g of raw.groups) {
    if (!isObj(g) || !isId(g.id) || groupIds.has(g.id)) return undefined;
    const a = g.restBetweenExercisesSeconds;
    const b = g.restBetweenRoundsSeconds;
    if (!isInt(a, 0, MAX_REST_SECONDS) || a % REST_STEP !== 0) return undefined;
    if (!isInt(b, 0, MAX_REST_SECONDS) || b % REST_STEP !== 0) return undefined;
    groupIds.add(g.id);
    groups.push({ id: g.id, restBetweenExercisesSeconds: a, restBetweenRoundsSeconds: b });
  }
  const exercises: ProgramDayDoc['exercises'] = [];
  const ids = new Set<string>();
  for (const e of raw.exercises) {
    if (!isObj(e) || !isId(e.id) || ids.has(e.id) || !isId(e.exerciseId)) return undefined;
    if (!SEED_RE.test(e.exerciseId) && !custom.has(e.exerciseId)) return undefined;
    if (e.repsMode !== 'same' && e.repsMode !== 'perSet') return undefined;
    if (!Array.isArray(e.plannedSets) || !isInt(e.plannedSets.length, 1, MAX_PLANNED_SETS)) {
      return undefined;
    }
    const plannedSets: ProgramDayDoc['exercises'][number]['plannedSets'] = [];
    for (const s of e.plannedSets) {
      if (!isObj(s) || typeof s.reps !== 'string' || s.reps.length > MAX_REPS_LENGTH) {
        return undefined;
      }
      const set: (typeof plannedSets)[number] = { reps: s.reps.trim() };
      if (s.durationSeconds !== undefined) {
        const d = s.durationSeconds;
        if (!isInt(d, PLANNED_DURATION_MIN_SECONDS, PLANNED_DURATION_MAX_SECONDS)) return undefined;
        if (d % DURATION_STEP !== 0) return undefined;
        set.durationSeconds = d;
      }
      if (s.weightKg !== undefined) {
        const w = s.weightKg;
        if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 2000) return undefined;
        set.weightKg = w;
      }
      plannedSets.push(set);
    }
    const doc: (typeof exercises)[number] = {
      id: e.id,
      exerciseId: e.exerciseId,
      repsMode: e.repsMode,
      plannedSets,
    };
    if (e.groupId !== undefined) {
      if (typeof e.groupId !== 'string' || !groupIds.has(e.groupId)) return undefined;
      doc.groupId = e.groupId;
    }
    if (e.restSeconds !== undefined) {
      if (!isInt(e.restSeconds, 0, MAX_REST_SECONDS) || e.restSeconds % REST_STEP !== 0) {
        return undefined;
      }
      doc.restSeconds = e.restSeconds;
    }
    ids.add(e.id);
    exercises.push(doc);
  }
  // A group has 2..MAX_GROUP_SIZE members, next to each other (the phone's own rule).
  for (const gid of groupIds) {
    const at = exercises.flatMap((e, i) => (e.groupId === gid ? [i] : []));
    if (at.length < 2 || at.length > MAX_GROUP_SIZE) return undefined;
    if (at[at.length - 1]! - at[0]! !== at.length - 1) return undefined;
  }
  return { id: raw.id, name: dayName, groups, exercises };
}

/** The clean program, or a short reason it is invalid. */
export function parseProgram(raw: unknown): ProgramDoc | string {
  if (!isObj(raw)) return 'invalid_program';
  const programName = name(raw.name, NAME_MAX_LENGTH);
  if (programName === undefined) return 'invalid_name';
  if (!Array.isArray(raw.weeks) || !isInt(raw.weeks.length, 1, MAX_WEEKS)) return 'invalid_weeks';
  const rawExercises = raw.exercises ?? [];
  if (!Array.isArray(rawExercises) || rawExercises.length > MAX_CUSTOM_EXERCISES) {
    return 'invalid_exercises';
  }
  const exercises: ProgramExerciseDoc[] = [];
  const custom = new Set<string>();
  for (const e of rawExercises) {
    const doc = parseExercise(e);
    if (!doc || custom.has(doc.id)) return 'invalid_exercise';
    custom.add(doc.id);
    exercises.push(doc);
  }
  const weeks: ProgramWeekDoc[] = [];
  const seen = new Set<string>();
  let days = 0;
  let rows = 1;
  for (const w of raw.weeks) {
    if (!isObj(w) || !isId(w.id) || !Array.isArray(w.days) || seen.has(w.id)) {
      return 'invalid_week';
    }
    seen.add(w.id);
    const week: ProgramWeekDoc = { id: w.id, days: [] };
    if (w.name !== undefined) {
      const n = name(w.name, NAME_MAX_LENGTH);
      if (n === undefined) return 'invalid_week';
      week.name = n;
    }
    for (const d of w.days) {
      const day = parseDay(d, custom);
      if (!day || seen.has(day.id)) return 'invalid_day';
      seen.add(day.id);
      for (const child of [...day.groups, ...day.exercises]) {
        if (seen.has(child.id)) return 'invalid_day';
        seen.add(child.id);
      }
      days += 1;
      rows += 1 + day.groups.length + day.exercises.length;
      week.days.push(day);
    }
    rows += 1;
    weeks.push(week);
  }
  if (days > MAX_DAYS) return 'too_many_days';
  if (rows > MAX_PROGRAM_ROWS) return 'program_too_large';
  return { name: programName, weeks, exercises };
}

export interface BuiltRow {
  entity:
    'routine' | 'routineWeek' | 'routineDay' | 'plannedGroup' | 'plannedExercise' | 'exercise';
  id: string;
  payload: Obj;
}

export interface BuildContext {
  assignmentId: string;
  studentId: string;
  coachId: string;
  coachName: string;
  nowIso: string;
}

/** The id a coach's id gets in the student's rows: `<assignmentId>:<id>`, unless it already has it. */
export function childId(assignmentId: string, id: string): string {
  return id.startsWith(`${assignmentId}:`) ? id : `${assignmentId}:${id}`;
}

function customPrefix(studentId: string, coachId: string): string {
  return `cx:${studentId}:${coachId}:`;
}

/** The student's id for an exercise of the program: `seed-*` shared, the coach's own `cx:…`. */
export function exerciseRowId(studentId: string, coachId: string, id: string): string {
  if (SEED_RE.test(id)) return id;
  const prefix = customPrefix(studentId, coachId);
  return id.startsWith(prefix) ? id : `${prefix}${id}`;
}

/** Back to the coach's own exercise id. */
function coachExerciseId(studentId: string, coachId: string, id: string): string {
  const prefix = customPrefix(studentId, coachId);
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

/** Routine, weeks, days, groups and planned exercises of a program (the routine row without isActive/archived). */
export function buildProgramRows(doc: ProgramDoc, ctx: BuildContext): BuiltRow[] {
  const { assignmentId, studentId, coachId, nowIso } = ctx;
  const rows: BuiltRow[] = [
    {
      entity: 'routine',
      id: assignmentId,
      payload: {
        id: assignmentId,
        name: doc.name,
        isActive: false,
        archived: false,
        authorId: coachId,
        authorName: ctx.coachName,
        createdAt: nowIso,
        updatedAt: nowIso,
        ownerId: studentId,
        createdBy: coachId,
      },
    },
  ];
  let dayOrder = 0;
  doc.weeks.forEach((week, weekOrder) => {
    const weekId = childId(assignmentId, week.id);
    rows.push({
      entity: 'routineWeek',
      id: weekId,
      payload: {
        id: weekId,
        routineId: assignmentId,
        order: weekOrder,
        ...(week.name === undefined ? {} : { name: week.name }),
      },
    });
    for (const day of week.days) {
      const dayId = childId(assignmentId, day.id);
      rows.push({
        entity: 'routineDay',
        id: dayId,
        payload: {
          id: dayId,
          routineId: assignmentId,
          weekId,
          name: day.name,
          order: dayOrder++,
        },
      });
      for (const g of day.groups) {
        const id = childId(assignmentId, g.id);
        rows.push({
          entity: 'plannedGroup',
          id,
          payload: {
            id,
            dayId,
            restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
            restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        });
      }
      day.exercises.forEach((e, order) => {
        const id = childId(assignmentId, e.id);
        rows.push({
          entity: 'plannedExercise',
          id,
          payload: {
            id,
            dayId,
            exerciseId: exerciseRowId(studentId, coachId, e.exerciseId),
            ...(e.groupId === undefined ? {} : { groupId: childId(assignmentId, e.groupId) }),
            order,
            repsMode: e.repsMode,
            plannedSets: e.plannedSets,
            ...(e.restSeconds === undefined ? {} : { restSeconds: e.restSeconds }),
          },
        });
      });
    }
  });
  return rows;
}

/** The coach's custom exercises as rows of the student's catalog. */
export function buildExerciseRows(doc: ProgramDoc, ctx: BuildContext): BuiltRow[] {
  return doc.exercises.map((e) => {
    const id = exerciseRowId(ctx.studentId, ctx.coachId, e.id);
    return {
      entity: 'exercise',
      id,
      payload: {
        id,
        name: e.name,
        muscleGroup: e.muscleGroup,
        ...(e.secondaryMuscleGroups === undefined
          ? {}
          : { secondaryMuscleGroups: e.secondaryMuscleGroups }),
        ...(e.equipment === undefined ? {} : { equipment: e.equipment }),
        trackingType: e.trackingType,
        ...(e.usesLoad === undefined ? {} : { usesLoad: e.usesLoad }),
        movementPattern: e.movementPattern,
        isCustom: true,
        createdAt: ctx.nowIso,
        updatedAt: ctx.nowIso,
        ownerId: ctx.studentId,
        createdBy: ctx.coachId,
        authorId: ctx.coachId,
      },
    };
  });
}

/** Stored rows (live ones, payloads parsed) back into a ProgramDoc, with the coach's own exercise ids. */
export function rowsToProgram(
  rows: { entity: string; payload: Obj }[],
  exercises: Map<string, Obj>,
  studentId: string,
  coachId: string,
): ProgramDoc {
  const of = (entity: string) => rows.filter((r) => r.entity === entity).map((r) => r.payload);
  const byOrder = (a: Obj, b: Obj) => Number(a.order) - Number(b.order);
  const routine = of('routine')[0] ?? {};
  const days = of('routineDay').sort(byOrder);
  const groups = of('plannedGroup');
  const planned = of('plannedExercise');
  const used = new Set<string>();
  const weeks: ProgramWeekDoc[] = of('routineWeek')
    .sort(byOrder)
    .map((w) => ({
      id: String(w.id),
      ...(typeof w.name === 'string' ? { name: w.name } : {}),
      days: days
        .filter((d) => d.weekId === w.id)
        .map((d) => ({
          id: String(d.id),
          name: String(d.name),
          groups: groups
            .filter((g) => g.dayId === d.id)
            .map((g) => ({
              id: String(g.id),
              restBetweenExercisesSeconds: Number(g.restBetweenExercisesSeconds),
              restBetweenRoundsSeconds: Number(g.restBetweenRoundsSeconds),
            })),
          exercises: planned
            .filter((p) => p.dayId === d.id)
            .sort(byOrder)
            .map((p) => {
              const exerciseId = coachExerciseId(studentId, coachId, String(p.exerciseId));
              used.add(String(p.exerciseId));
              return {
                id: String(p.id),
                exerciseId,
                ...(typeof p.groupId === 'string' ? { groupId: p.groupId } : {}),
                repsMode: p.repsMode as 'same' | 'perSet',
                plannedSets: p.plannedSets as ProgramDayDoc['exercises'][number]['plannedSets'],
                ...(typeof p.restSeconds === 'number' ? { restSeconds: p.restSeconds } : {}),
              };
            }),
        })),
    }));
  const docs: ProgramExerciseDoc[] = [];
  for (const rowId of used) {
    const p = exercises.get(rowId);
    if (!p) continue;
    docs.push({
      id: coachExerciseId(studentId, coachId, rowId),
      name: String(p.name),
      muscleGroup: String(p.muscleGroup),
      ...(Array.isArray(p.secondaryMuscleGroups)
        ? { secondaryMuscleGroups: p.secondaryMuscleGroups as string[] }
        : {}),
      ...(typeof p.equipment === 'string' ? { equipment: p.equipment } : {}),
      trackingType: p.trackingType as 'reps' | 'time',
      ...(typeof p.usesLoad === 'boolean' ? { usesLoad: p.usesLoad } : {}),
      movementPattern: String(p.movementPattern),
    });
  }
  return { name: String(routine.name ?? ''), weeks, exercises: docs };
}
