import { describe, expect, it } from '@jest/globals';
import { createInMemoryRepositories, type ID, type Repositories } from '@gym/core';

import { createRoutineBuilder } from './builder';

async function seed(days = 2, perDay = 3, name = 'Fuerza 4 días') {
  const repos: Repositories = createInMemoryRepositories();
  const catalog = (await repos.exercises.list()).filter((e) => e.trackingType === 'reps');
  const routine = await repos.routines.create({ name });
  const dayIds: ID[] = [];
  for (let d = 0; d < days; d++) {
    const day = await repos.routines.addDay(routine.id, { name: `Día ${d + 1}` });
    dayIds.push(day.id);
    await repos.routines.addPlannedExercises(
      day.id,
      Array.from({ length: perDay }, (_, i) => ({
        exerciseId: catalog[(d * perDay + i) % catalog.length]!.id,
        repsMode: 'same' as const,
        plannedSets: Array.from({ length: 3 }, () => ({ reps: '8-10', weightKg: 60 + i })),
        restSeconds: 90,
      })),
    );
  }
  return { repos, routineId: routine.id, dayIds, builder: createRoutineBuilder(repos) };
}

const day = async (repos: Repositories, id: ID) => (await repos.routines.getDay(id))!;
const shape = (d: Awaited<ReturnType<typeof day>>) =>
  d.exercises.map((e) => [e.exerciseId, e.repsMode, e.plannedSets, e.restSeconds, !!e.groupId]);

describe('copy and paste', () => {
  it('copies a whole day and pastes it into another day with new ids', async () => {
    const { repos, dayIds, builder } = await seed();
    const { clip, toast } = await builder.copy(dayIds[0]!);
    expect(toast).toBe('Copiado: Día 1');
    const res = await builder.paste(clip, dayIds[1]!);
    expect(res.toast).toMatch(/^Pegado: .* en Día 2$/);
    const source = await day(repos, dayIds[0]!);
    const target = await day(repos, dayIds[1]!);
    expect(target.exercises).toHaveLength(6);
    expect(shape(target).slice(3)).toEqual(shape(source));
    const ids = new Set(source.exercises.map((e) => e.id));
    expect(target.exercises.slice(3).every((e) => !ids.has(e.id))).toBe(true);
    expect(res.createdIds).toEqual(target.exercises.slice(3).map((e) => e.id));
  });

  it('copies chosen exercises only, in day order, and names them in the toast', async () => {
    const { repos, dayIds, builder } = await seed();
    const source = await day(repos, dayIds[0]!);
    const [a, , c] = source.exercises;
    const { clip, toast } = await builder.copy(dayIds[0]!, [c!.id, a!.id]);
    expect(clip.items.map((i) => i.exerciseId)).toEqual([a!.exerciseId, c!.exerciseId]);
    expect(toast).toMatch(/^Copiado: .+ y .+$/);
    const names = clip.items.map((i) => i.name);
    expect((await builder.paste(clip, dayIds[1]!)).toast).toBe(
      `Pegado: ${names[0]} y ${names[1]} en Día 2`,
    );
  });

  it('pastes into a day of another routine and keeps timed sets, weights and rest', async () => {
    const { repos, dayIds, builder } = await seed();
    const other = await repos.routines.create({ name: 'Otra' });
    const target = await repos.routines.addDay(other.id, { name: 'Torso B' });
    const timed = (await repos.exercises.list()).find((e) => e.trackingType === 'time')!;
    const [p] = await repos.routines.addPlannedExercises(dayIds[0]!, [
      {
        exerciseId: timed.id,
        repsMode: 'perSet',
        plannedSets: [
          { reps: '', durationSeconds: 45, weightKg: 10 },
          { reps: '', durationSeconds: 60 },
        ],
        restSeconds: 0,
      },
    ]);
    const { clip } = await builder.copy(dayIds[0]!, [p!.id]);
    await builder.paste(clip, target.id);
    const pasted = (await day(repos, target.id)).exercises[0]!;
    expect(pasted.plannedSets).toEqual(p!.plannedSets);
    expect(pasted.restSeconds).toBe(0);
    expect(pasted.id).not.toBe(p!.id);
  });

  it('undo of a paste removes exactly what was pasted', async () => {
    const { repos, dayIds, builder } = await seed();
    const before = shape(await day(repos, dayIds[1]!));
    const { clip } = await builder.copy(dayIds[0]!);
    await builder.paste(clip, dayIds[1]!);
    expect(builder.canUndo()).toBe(true);
    await builder.undo();
    expect(shape(await day(repos, dayIds[1]!))).toEqual(before);
    expect(builder.canUndo()).toBe(false);
    expect(await builder.undo()).toBeNull();
  });

  it('refuses an empty clip', async () => {
    const { dayIds, builder } = await seed(1, 0);
    const { clip } = await builder.copy(dayIds[0]!);
    await expect(builder.paste(clip, dayIds[0]!)).rejects.toThrow('Nothing to paste');
  });
});

describe('groups', () => {
  async function withGroup() {
    const s = await seed(2, 4);
    const d = await day(s.repos, s.dayIds[0]!);
    const [a, b, c] = d.exercises;
    await s.repos.routines.createPlannedGroup(d.id, [a!.id, b!.id], {
      restBetweenExercisesSeconds: 15,
      restBetweenRoundsSeconds: 120,
    });
    return { ...s, ids: [a!.id, b!.id, c!.id] };
  }

  it('a copied day keeps its group with the same rests', async () => {
    const { repos, dayIds, builder } = await withGroup();
    const { clip } = await builder.copy(dayIds[0]!);
    await builder.paste(clip, dayIds[1]!);
    const target = await day(repos, dayIds[1]!);
    const pasted = target.exercises.slice(4);
    expect(pasted[0]!.groupId).toBeDefined();
    expect(pasted[0]!.groupId).toBe(pasted[1]!.groupId);
    expect(pasted[2]!.groupId).toBeUndefined();
    const g = target.groups.find((x) => x.id === pasted[0]!.groupId)!;
    expect([g.restBetweenExercisesSeconds, g.restBetweenRoundsSeconds]).toEqual([15, 120]);
    expect(target.groups).toHaveLength(1);
  });

  it('a lone member of a group is pasted ungrouped; two members stay grouped', async () => {
    const { repos, dayIds, ids, builder } = await withGroup();
    await builder.paste((await builder.copy(dayIds[0]!, [ids[0]!, ids[2]!])).clip, dayIds[1]!);
    expect((await day(repos, dayIds[1]!)).groups).toHaveLength(0);
    await builder.paste((await builder.copy(dayIds[0]!, [ids[0]!, ids[1]!])).clip, dayIds[1]!);
    expect((await day(repos, dayIds[1]!)).groups).toHaveLength(1);
  });
});

describe('duplicate', () => {
  it('duplicates a day right after the original, and undo deletes it', async () => {
    const { repos, routineId, dayIds, builder } = await seed(3, 2);
    const res = await builder.duplicateDay(dayIds[0]!);
    const r = (await repos.routines.getById(routineId))!;
    expect(r.days.map((d) => d.name)).toEqual(['Día 1', 'Día 1 (copia)', 'Día 2', 'Día 3']);
    expect(r.days[1]!.id).toBe(res.dayId);
    expect(shape(r.days[1]!)).toEqual(shape(r.days[0]!));
    await builder.undo();
    expect((await repos.routines.getById(routineId))!.days.map((d) => d.name)).toEqual([
      'Día 1',
      'Día 2',
      'Día 3',
    ]);
  });

  it('cuts long day names so the copy still fits', async () => {
    const long = 'Piernas y glúteos con énfasis en cuádriceps A';
    const s = await seed(1, 1);
    await s.repos.routines.updateDay(s.dayIds[0]!, { name: long.slice(0, 40) });
    const res = await s.builder.duplicateDay(s.dayIds[0]!);
    const copy = await day(s.repos, res.dayId);
    expect(copy.name.length).toBeLessThanOrEqual(40);
    expect(copy.name.endsWith(' (copia)')).toBe(true);
  });

  it('duplicates a routine for a student: «Fuerza 4 días · Lautaro», inactive, undoable', async () => {
    const { repos, routineId, builder } = await seed(2, 2);
    await repos.routines.setActive(routineId);
    const res = await builder.duplicateRoutine(routineId, 'Lautaro');
    const copy = (await repos.routines.getById(res.routineId))!;
    expect(copy.name).toBe('Fuerza 4 días · Lautaro');
    expect(copy.isActive).toBe(false);
    expect(copy.days).toHaveLength(2);
    expect((await repos.routines.getById(routineId))!.isActive).toBe(true);
    await builder.undo();
    expect(await repos.routines.getById(res.routineId)).toBeNull();
  });

  it('names the copy «(copia)» without a student and fits a 40-char name', async () => {
    const name = 'N'.repeat(40);
    const { repos, routineId, builder } = await seed(1, 1, name);
    const res = await builder.duplicateRoutine(routineId);
    const copy = (await repos.routines.getById(res.routineId))!;
    expect(copy.name.length).toBeLessThanOrEqual(40);
    expect(copy.name.endsWith(' (copia)')).toBe(true);
    const res2 = await builder.duplicateRoutine(routineId, 'Lautaro Fernández de la Vega Ruiz');
    expect((await repos.routines.getById(res2.routineId))!.name.length).toBeLessThanOrEqual(40);
  });
});

describe('cell edits and undo', () => {
  it('persists an edit, rejects an invalid one without touching data, and undoes', async () => {
    const { repos, dayIds, builder } = await seed(1, 2);
    const p = (await day(repos, dayIds[0]!)).exercises[0]!;
    const cell = { dayId: dayIds[0]!, plannedId: p.id, field: 'kg' as const };
    expect(await builder.editCell(cell, 'abc')).toEqual({
      ok: false,
      error: 'Poné un número, por ejemplo 82,5.',
    });
    expect(builder.canUndo()).toBe(false);
    expect(await builder.editCell(cell, '82,5')).toMatchObject({ ok: true });
    expect((await day(repos, dayIds[0]!)).exercises[0]!.plannedSets.map((s) => s.weightKg)).toEqual(
      [82.5, 82.5, 82.5],
    );
    await builder.editCell({ ...cell, field: 'sets' }, '5');
    await builder.undo();
    await builder.undo();
    expect((await day(repos, dayIds[0]!)).exercises[0]!.plannedSets).toEqual(p.plannedSets);
  });

  it('undo goes back several steps in order', async () => {
    const { repos, dayIds, builder } = await seed(1, 1);
    const p = (await day(repos, dayIds[0]!)).exercises[0]!;
    const cell = { dayId: dayIds[0]!, plannedId: p.id, field: 'reps' as const };
    await builder.editCell(cell, '5');
    await builder.editCell(cell, '12');
    const reps = async () => (await day(repos, dayIds[0]!)).exercises[0]!.plannedSets[0]!.reps;
    expect(await reps()).toBe('12');
    await builder.undo();
    expect(await reps()).toBe('5');
    await builder.undo();
    expect(await reps()).toBe('8-10');
  });

  it('caps the history', async () => {
    const { dayIds, repos, builder } = await seed(1, 1);
    const p = (await day(repos, dayIds[0]!)).exercises[0]!;
    for (let i = 0; i < 60; i++) {
      await builder.editCell({ dayId: dayIds[0]!, plannedId: p.id, field: 'reps' }, String(i + 1));
    }
    let n = 0;
    while (await builder.undo()) n++;
    expect(n).toBe(50);
  });
});

describe('delete with undo', () => {
  it('restores an exercise in its position', async () => {
    const { repos, dayIds, builder } = await seed(1, 4);
    const before = await day(repos, dayIds[0]!);
    const target = before.exercises[1]!;
    const res = await builder.deleteExercise(target.id, dayIds[0]!);
    expect(res.toast).toMatch(/^Borrado: /);
    expect((await day(repos, dayIds[0]!)).exercises).toHaveLength(3);
    await builder.undo();
    expect(shape(await day(repos, dayIds[0]!))).toEqual(shape(before));
  });

  it('restores a member of a group, whether the group survived or dissolved', async () => {
    const { repos, dayIds, builder } = await seed(1, 4);
    const d = await day(repos, dayIds[0]!);
    const [a, b, c] = d.exercises;
    await repos.routines.createPlannedGroup(d.id, [a!.id, b!.id, c!.id]);
    const before = await day(repos, d.id);
    await builder.deleteExercise(b!.id, d.id);
    await builder.undo();
    expect(shape(await day(repos, d.id))).toEqual(shape(before));
    expect((await day(repos, d.id)).groups).toHaveLength(1);

    const two = await seed(1, 3);
    const d2 = await day(two.repos, two.dayIds[0]!);
    await two.repos.routines.createPlannedGroup(d2.id, [d2.exercises[0]!.id, d2.exercises[1]!.id]);
    const before2 = await day(two.repos, d2.id);
    await two.builder.deleteExercise(d2.exercises[1]!.id, d2.id);
    expect((await day(two.repos, d2.id)).groups).toHaveLength(0);
    await two.builder.undo();
    expect(shape(await day(two.repos, d2.id))).toEqual(shape(before2));
    expect((await day(two.repos, d2.id)).groups).toHaveLength(1);
  });

  it('restores a deleted day in place, with groups', async () => {
    const { repos, routineId, dayIds, builder } = await seed(3, 3);
    const d = await day(repos, dayIds[1]!);
    await repos.routines.createPlannedGroup(d.id, [d.exercises[0]!.id, d.exercises[1]!.id]);
    const before = await day(repos, d.id);
    await builder.deleteDay(d.id);
    expect((await repos.routines.getById(routineId))!.days).toHaveLength(2);
    await builder.undo();
    const r = (await repos.routines.getById(routineId))!;
    expect(r.days.map((x) => x.name)).toEqual(['Día 1', 'Día 2', 'Día 3']);
    expect(shape(r.days[1]!)).toEqual(shape(before));
    expect(r.days[1]!.groups).toHaveLength(1);
  });
});

describe('read-only routines', () => {
  it('refuses to paste or edit in an assigned routine', async () => {
    const { repos, dayIds, builder } = await seed(1, 1);
    const { clip } = await builder.copy(dayIds[0]!);
    const spy = await repos.routines.getDay(dayIds[0]!);
    const ro = createRoutineBuilder({
      exercises: repos.exercises,
      routines: {
        ...repos.routines,
        getDay: async (id: ID) => ({ ...(await repos.routines.getDay(id))!, readOnly: true }),
      } as Repositories['routines'],
    });
    await expect(ro.paste(clip, dayIds[0]!)).rejects.toThrow('read-only');
    await expect(
      ro.editCell({ dayId: dayIds[0]!, plannedId: spy!.exercises[0]!.id, field: 'sets' }, '4'),
    ).rejects.toThrow('read-only');
  });
});

describe('big routine: 6 days x 10 exercises', () => {
  it('duplicates, copies days across, edits and undoes everything', async () => {
    const { repos, routineId, dayIds, builder } = await seed(6, 10, 'R'.repeat(40));
    const r = (await repos.routines.getById(routineId))!;
    expect(r.days.flatMap((d) => d.exercises)).toHaveLength(60);
    await builder.duplicateDay(dayIds[5]!);
    await builder.paste((await builder.copy(dayIds[0]!)).clip, dayIds[3]!);
    const after = (await repos.routines.getById(routineId))!;
    expect(after.days).toHaveLength(7);
    expect(after.days[6]!.exercises).toHaveLength(10);
    expect(after.days[3]!.exercises).toHaveLength(20);
    await builder.undo();
    await builder.undo();
    const back = (await repos.routines.getById(routineId))!;
    expect(back.days.map((d) => d.exercises.length)).toEqual([10, 10, 10, 10, 10, 10]);
  });
});

describe('builder actions for the UI', () => {
  it('adds an exercise with the default plan, and a timed one with timed sets; undo removes it', async () => {
    const { repos, dayIds, builder } = await seed(1, 0);
    const all = await repos.exercises.list();
    const reps = all.find((e) => e.trackingType === 'reps')!;
    const timed = all.find((e) => e.trackingType === 'time')!;
    const a = await builder.addExercise(dayIds[0]!, reps.id);
    const b = await builder.addExercise(dayIds[0]!, timed.id);
    expect(a.toast).toBe(`Agregado: ${reps.name} en Día 1`);
    const d = await day(repos, dayIds[0]!);
    expect(d.exercises[0]!.plannedSets).toHaveLength(3);
    expect(d.exercises[1]!.plannedSets[0]!.durationSeconds).toBeDefined();
    expect(b.createdIds).toEqual([d.exercises[1]!.id]);
    await builder.undo();
    expect((await day(repos, dayIds[0]!)).exercises).toHaveLength(1);
  });

  it('adds, renames and moves days and renames the routine, each undoable', async () => {
    const { repos, routineId, dayIds, builder } = await seed(2, 1);
    const names = async () => (await repos.routines.getById(routineId))!.days.map((d) => d.name);
    const added = await builder.addDay(routineId);
    expect(await names()).toEqual(['Día 1', 'Día 2', 'Día 3']);
    await builder.renameDay(added.dayId, 'Torso B');
    await builder.moveDay(added.dayId, -1);
    expect(await names()).toEqual(['Día 1', 'Torso B', 'Día 2']);
    expect((await builder.moveDay(dayIds[0]!, -1)).toast).toMatch(/borde/);
    await builder.renameRoutine(routineId, 'Otra');
    expect((await repos.routines.getById(routineId))!.name).toBe('Otra');
    await builder.undo();
    expect((await repos.routines.getById(routineId))!.name).toBe('Fuerza 4 días');
    await builder.undo(); // the edge move recorded nothing
    expect(await names()).toEqual(['Día 1', 'Día 2', 'Torso B']);
    await builder.undo();
    expect(await names()).toEqual(['Día 1', 'Día 2', 'Día 3']);
    await builder.undo();
    expect(await names()).toEqual(['Día 1', 'Día 2']);
  });

  it('sets and clears the rest, groups with the next exercise and ungroups, with undo', async () => {
    const { repos, dayIds, builder } = await seed(1, 3);
    const d = await day(repos, dayIds[0]!);
    const [a, b, c] = d.exercises;
    await builder.setRest(a!.id, d.id, 120);
    expect((await day(repos, d.id)).exercises[0]!.restSeconds).toBe(120);
    await builder.setRest(a!.id, d.id, null);
    expect((await day(repos, d.id)).exercises[0]!.restSeconds).toBeUndefined();
    await builder.undo();
    expect((await day(repos, d.id)).exercises[0]!.restSeconds).toBe(120);
    await builder.undo();
    expect((await day(repos, d.id)).exercises[0]!.restSeconds).toBe(90);

    await builder.groupWithNext(a!.id, d.id);
    let g = await day(repos, d.id);
    expect(g.groups).toHaveLength(1);
    expect(g.exercises[0]!.groupId).toBe(g.exercises[1]!.groupId);
    await builder.groupWithNext(b!.id, d.id);
    g = await day(repos, d.id);
    expect(g.exercises.filter((e) => e.groupId)).toHaveLength(3);
    await expect(builder.groupWithNext(c!.id, d.id)).rejects.toThrow();
    await builder.undo();
    expect((await day(repos, d.id)).exercises.filter((e) => e.groupId)).toHaveLength(2);
    await builder.ungroup(a!.id, d.id);
    expect((await day(repos, d.id)).groups).toHaveLength(0);
    await builder.undo();
    expect((await day(repos, d.id)).groups).toHaveLength(1);
    await expect(builder.ungroup(c!.id, d.id)).rejects.toThrow('not in a group');
  });
});
