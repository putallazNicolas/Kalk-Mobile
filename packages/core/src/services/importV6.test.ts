import {
  EXPORT_VERSION,
  ValidationError,
  type Accessory,
  type ExportPayload,
  type Repositories,
} from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createDomainServices } from './index';

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ now })],
  ['sqlite', async (now) => createSqliteRepositories(await createSqlJsDriver(), { now })],
];

const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const T0 = '2026-12-01T10:00:00.000Z';

function clock() {
  let tick = 0;
  const base = new Date(2026, 11, 1, 8, 0).getTime();
  return () => new Date(base + 60_000 * tick++);
}

/** Source data: ticked, custom and deleted accessories, a tracked workout, exercise accessories. */
async function populate(repos: Repositories, now: () => Date) {
  const services = createDomainServices(repos, { now });
  await repos.accessories.update('seed-accessory-straps', { isVisible: true });
  await repos.accessories.update('seed-accessory-chalk', { isVisible: true });
  const mine = await repos.accessories.create({ name: 'Mi cosa' });
  const gone = await repos.accessories.create({ name: 'Borrada' });
  const custom = await repos.exercises.create({
    name: 'Mi remo',
    muscleGroup: 'back',
    movementPattern: 'pull',
  });
  await repos.accessories.setExerciseAccessories('seed-pull-up', [mine.id, 'seed-accessory-chalk']);
  await repos.settings.update({ accessoriesEnabled: true });
  const w = await repos.workouts.create({
    kind: 'free',
    name: 'Libre',
    startedAt: now().toISOString(),
    accessoriesTracked: true,
    exercises: [
      {
        exerciseId: 'seed-pull-up',
        plannedSets: 2,
        plannedReps: '2 × 8',
        plannedSetReps: ['8', '8'],
        sets: [
          { weightKg: 10, reps: 8, accessoryIds: ['seed-accessory-straps', mine.id, gone.id] },
          { weightKg: 10, accessoryIds: [mine.id] },
        ],
      },
      {
        exerciseId: custom.id,
        plannedSets: 1,
        plannedReps: '1 × 8',
        plannedSetReps: ['8'],
        sets: [{ weightKg: 40, reps: 8, accessoryIds: ['seed-accessory-chalk'] }],
      },
    ],
  });
  for (const s of w.exercises.flatMap((e) => e.sets).filter((s) => s.reps !== undefined)) {
    await repos.workouts.updateSet(s.id, { completed: true, completedAt: now().toISOString() });
  }
  await services.finishWorkout(w.id);
  await repos.accessories.delete(gone.id);
  return { services, mine, gone, custom, workoutId: w.id };
}

describe.each(BACKENDS)('export / import v6 from %s', (_fromName, buildFrom) => {
  describe.each(BACKENDS)('into %s', (_toName, buildTo) => {
    it('round-trips accessories, links, patterns and settings through JSON', async () => {
      const source = await buildFrom(clock());
      const { services, mine, gone, custom } = await populate(source, clock());
      const file = viaJson(await services.exportAllData());
      expect(file.version).toBe(EXPORT_VERSION);
      expect(file.version).toBe(8);
      expect(file.data.accessories).toHaveLength(8);
      expect(file.data.workoutSetAccessories).toHaveLength(5);
      expect(
        file.data.exerciseAccessories.map((r) => [r.exerciseId, r.accessoryId, r.order]),
      ).toEqual([
        ['seed-pull-up', mine.id, 0],
        ['seed-pull-up', 'seed-accessory-chalk', 1],
      ]);
      expect(file.data.settings.accessoriesEnabled).toBe(true);

      const target = await buildTo(clock());
      const result = await createDomainServices(target, { now: clock() }).importAllData(file);
      expect(result.skipped).toBeUndefined();
      const before = await source.backup.snapshot();
      const after = await target.backup.snapshot();
      expect(after.accessories).toEqual(before.accessories);
      expect(after.workoutSetAccessories).toEqual(before.workoutSetAccessories);
      expect(after.exerciseAccessories).toEqual(before.exerciseAccessories);
      expect(after.exercises).toEqual(before.exercises);
      expect(after.workouts).toEqual(before.workouts);
      expect(after.settings).toEqual(before.settings);

      const list = await target.accessories.list({ includeDeleted: true });
      expect(list.find((a) => a.id === gone.id)?.deletedAt).toBeDefined();
      expect(list.find((a) => a.id === 'seed-accessory-straps')?.isVisible).toBe(true);
      expect((await target.exercises.getById(custom.id))?.movementPattern).toBe('pull');
      expect((await target.exercises.getById('seed-pull-up'))?.accessoriesChosen).toBe(true);
      const w = (await target.workouts.listFinished())[0]!;
      expect(w.accessoriesTracked).toBe(true);
      const sets = (await target.workouts.getById(w.id))!.exercises[0]!.sets;
      expect(sets.map((s) => s.accessoryIds)).toEqual([
        ['seed-accessory-straps', mine.id, gone.id],
        [mine.id],
      ]);
      // And a second export of the target is the same file.
      const again = viaJson(await createDomainServices(target, { now: clock() }).exportAllData());
      expect(again.data.accessories).toEqual(file.data.accessories);
      expect(again.data.workoutSetAccessories).toEqual(file.data.workoutSetAccessories);
    });
  });
});

describe.each(BACKENDS)('import v6 files on %s', (_name, build) => {
  async function exported() {
    const source = await build(clock());
    const { services, ...rest } = await populate(source, clock());
    const file = viaJson(await services.exportAllData());
    const target = await build(clock());
    const targetServices = createDomainServices(target, { now: clock() });
    return { file, target, targetServices, ...rest };
  }
  const accessory = (id: string, name: string, extra: Partial<Accessory> = {}) => ({
    id,
    name,
    isCustom: true,
    isVisible: true,
    order: 99,
    defaultPatterns: [],
    createdAt: T0,
    updatedAt: T0,
    ownerId: 'local-user',
    createdBy: 'local-user',
    ...extra,
  });

  it('exports no links of deleted workouts, but keeps deleted accessories', async () => {
    const source = await build(clock());
    const { services, workoutId } = await populate(source, clock());
    await source.workouts.softDelete(workoutId);
    const file = await services.exportAllData();
    expect(file.data.workoutSetAccessories).toEqual([]);
    expect(file.data.accessories).toHaveLength(8);
    // The tombstone still has its links on the device.
    expect((await source.backup.snapshot()).workoutSetAccessories).toHaveLength(5);
  });

  describe('dedupe', () => {
    it('matches by seedKey: the same catalog accessory with another id is not duplicated', async () => {
      const { file, target, targetServices } = await exported();
      const straps = file.data.accessories.find((a) => a.seedKey === 'straps')!;
      const oldId = straps.id;
      straps.id = 'other-device-straps';
      for (const link of file.data.workoutSetAccessories) {
        if (link.accessoryId === oldId) link.accessoryId = straps.id;
      }
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toBeUndefined();
      const list = await target.accessories.list({ includeDeleted: true });
      expect(list.filter((a) => a.seedKey === 'straps').map((a) => a.id)).toEqual([
        'other-device-straps',
      ]);
      expect(list).toHaveLength(8);
      const sets = (await target.backup.snapshot()).workoutSetAccessories;
      expect(sets.filter((l) => l.accessoryId === 'other-device-straps')).toHaveLength(1);
    });

    it('two rows with the same seedKey are one; their links are remapped', async () => {
      const { file, target, targetServices } = await exported();
      const straps = file.data.accessories.find((a) => a.seedKey === 'straps')!;
      file.data.accessories.push({ ...straps, id: 'dup-straps' });
      const set = file.data.workoutSetAccessories[0]!;
      file.data.workoutSetAccessories.push({ ...set, accessoryId: 'dup-straps' });
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toEqual([expect.stringContaining('merged into "Straps"')]);
      expect(
        (await target.accessories.list({ includeDeleted: true })).map((a) => a.id),
      ).not.toContain('dup-straps');
      const links = (await target.backup.snapshot()).workoutSetAccessories;
      expect(links.filter((l) => l.accessoryId === 'dup-straps')).toHaveLength(0);
      expect(new Set(links.map((l) => `${l.workoutSetId}|${l.accessoryId}`)).size).toBe(
        links.length,
      );
    });

    it('without seedKey it matches by name without case: a custom "straps" becomes the catalog one', async () => {
      const { file, target, targetServices } = await exported();
      const strapsIndex = file.data.accessories.findIndex((a) => a.seedKey === 'straps');
      const straps = file.data.accessories[strapsIndex]!;
      const oldId = straps.id;
      file.data.accessories[strapsIndex] = accessory('custom-straps', 'STRAPS', {
        isVisible: true,
        order: straps.order,
      });
      for (const link of file.data.workoutSetAccessories) {
        if (link.accessoryId === oldId) link.accessoryId = 'custom-straps';
      }
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toBeUndefined();
      const list = await target.accessories.list({ includeDeleted: true });
      expect(list).toHaveLength(8);
      const adopted = list.find((a) => a.id === 'custom-straps')!;
      expect(adopted).toMatchObject({
        seedKey: 'straps',
        isCustom: false,
        defaultPatterns: ['pull'],
        name: 'STRAPS',
      });
      expect(list.filter((a) => a.seedKey === 'straps')).toHaveLength(1);
    });

    it('custom accessories with the same name without case are merged; a deleted one is kept apart', async () => {
      const { file, target, targetServices } = await exported();
      file.data.accessories.push(
        accessory('c1', 'Muñequera x', { order: 20 }),
        accessory('c2', 'MUÑEQUERA X', { order: 21 }),
        accessory('c3', 'muñequera x', { order: 22, deletedAt: T0 }),
      );
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toHaveLength(1);
      const list = await target.accessories.list({ includeDeleted: true });
      expect(list.map((a) => a.id)).toEqual(expect.arrayContaining(['c1', 'c3']));
      expect(list.map((a) => a.id)).not.toContain('c2');
      expect(list.map((a) => a.order)).toEqual(list.map((_, i) => i));
    });

    it('catalog accessories missing from the file are added back, hidden', async () => {
      const { file, target, targetServices } = await exported();
      file.data.accessories = file.data.accessories.filter(
        (a) => a.seedKey !== 'belt' && a.seedKey !== 'chalk',
      );
      file.data.workoutSetAccessories = file.data.workoutSetAccessories.filter(
        (l) => l.accessoryId !== 'seed-accessory-chalk',
      );
      file.data.exerciseAccessories = file.data.exerciseAccessories.filter(
        (l) => l.accessoryId !== 'seed-accessory-chalk',
      );
      await targetServices.importAllData(file);
      const list = await target.accessories.list();
      expect(list.filter((a) => a.seedKey).map((a) => a.seedKey)).toHaveLength(6);
      expect(list.find((a) => a.seedKey === 'belt')).toMatchObject({
        id: 'seed-accessory-belt',
        isVisible: false,
        name: 'Cinturón',
      });
      expect(list.map((a) => a.order)).toEqual(list.map((_, i) => i));
    });
  });

  describe('links to something that does not exist', () => {
    it('drops and reports links to a missing set, accessory or exercise', async () => {
      const { file, target, targetServices } = await exported();
      const validSet = file.data.workoutSetAccessories[0]!;
      file.data.workoutSetAccessories.push(
        { workoutSetId: 'no-such-set', accessoryId: 'seed-accessory-straps', createdAt: T0 },
        { workoutSetId: validSet.workoutSetId, accessoryId: 'no-such-accessory', createdAt: T0 },
      );
      file.data.exerciseAccessories.push(
        {
          exerciseId: 'no-such-exercise',
          accessoryId: 'seed-accessory-straps',
          order: 0,
          updatedAt: T0,
        },
        {
          exerciseId: 'seed-pull-up',
          accessoryId: 'no-such-accessory',
          order: 5,
          updatedAt: T0,
        },
      );
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toHaveLength(4);
      expect(result.skipped).toEqual(
        expect.arrayContaining([
          expect.stringContaining('set no-such-set does not exist'),
          expect.stringContaining('accessory no-such-accessory does not exist'),
          expect.stringContaining('exercise no-such-exercise does not exist'),
        ]),
      );
      const snap = await target.backup.snapshot();
      expect(snap.workoutSetAccessories).toHaveLength(5);
      expect(snap.exerciseAccessories).toHaveLength(2);
    });

    it('a link to a set that was skipped (invalid) is dropped and reported too', async () => {
      const { file, target, targetServices } = await exported();
      const link = file.data.workoutSetAccessories[0]!;
      const set = file.data.workoutSets.find((s) => s.id === link.workoutSetId)!;
      set.durationSeconds = 30; // a reps exercise cannot have seconds: the set is skipped
      const result = await targetServices.importAllData(file);
      expect(result.skipped?.length).toBeGreaterThanOrEqual(2);
      expect(result.skipped?.some((m) => m.includes(`set ${set.id} does not exist`))).toBe(true);
      const ids = new Set((await target.backup.snapshot()).workoutSets.map((s) => s.id));
      for (const l of (await target.backup.snapshot()).workoutSetAccessories) {
        expect(ids.has(l.workoutSetId)).toBe(true);
      }
    });

    it('duplicate links are kept once, silently', async () => {
      const { file, target, targetServices } = await exported();
      file.data.workoutSetAccessories.push({ ...file.data.workoutSetAccessories[0]! });
      file.data.exerciseAccessories.push({ ...file.data.exerciseAccessories[0]! });
      const result = await targetServices.importAllData(file);
      expect(result.skipped).toBeUndefined();
      const snap = await target.backup.snapshot();
      expect(snap.workoutSetAccessories).toHaveLength(5);
      expect(snap.exerciseAccessories).toHaveLength(2);
    });
  });

  describe('validation', () => {
    it.each([
      ['an unknown seedKey', (f: ExportPayload) => (f.data.accessories[0]!.seedKey = 'x' as never)],
      [
        'an unknown movementPattern',
        (f: ExportPayload) => (f.data.exercises[0]!.movementPattern = 'x' as never),
      ],
      [
        'a bad defaultPatterns',
        (f: ExportPayload) => (f.data.accessories[0]!.defaultPatterns = ['x'] as never),
      ],
      [
        'a link without createdAt',
        (f: ExportPayload) =>
          delete (f.data.workoutSetAccessories[0] as never as { createdAt?: string }).createdAt,
      ],
      [
        'accessories that is not an array',
        (f: ExportPayload) => ((f.data as unknown as { accessories: unknown }).accessories = {}),
      ],
    ])('rejects %s, changing nothing', async (_what, mutate) => {
      const { file, target, targetServices } = await exported();
      const before = await target.backup.snapshot();
      mutate(file);
      await expect(targetServices.importAllData(file)).rejects.toBeInstanceOf(ValidationError);
      expect(await target.backup.snapshot()).toEqual(before);
    });
  });

  describe('older files', () => {
    /** What a v5 app exported: no accessory arrays, no accessory fields, no accessoriesEnabled. */
    function asV5(file: ExportPayload): Record<string, unknown> {
      const data = viaJson(file.data) as unknown as Record<string, unknown>;
      delete data.accessories;
      delete data.workoutSetAccessories;
      delete data.exerciseAccessories;
      for (const e of data.exercises as Record<string, unknown>[]) {
        delete e.movementPattern;
        delete e.accessoriesChosen;
      }
      for (const w of data.workouts as Record<string, unknown>[]) delete w.accessoriesTracked;
      delete (data.settings as Record<string, unknown>).accessoriesEnabled;
      return { ...file, version: 5, data };
    }

    it('a v5 file imports with no accessories, the catalog movementPattern and "isolation" for custom ones', async () => {
      const { file, target, targetServices } = await exported();
      const result = await targetServices.importAllData(asV5(file));
      expect(result.skipped).toBeUndefined();
      const snap = await target.backup.snapshot();
      expect(snap.accessories.map((a) => [a.seedKey, a.isVisible, a.order])).toEqual([
        ['straps', false, 0],
        ['belt', false, 1],
        ['wrist_wraps', false, 2],
        ['knee_sleeves', false, 3],
        ['elbow_sleeves', false, 4],
        ['chalk', false, 5],
      ]);
      expect(snap.workoutSetAccessories).toEqual([]);
      expect(snap.exerciseAccessories).toEqual([]);
      expect(snap.settings.accessoriesEnabled).toBe(false);
      expect((await target.exercises.getById('seed-pull-up'))?.movementPattern).toBe('pull');
      expect((await target.exercises.getById('seed-squat'))?.movementPattern).toBe('squat');
      expect((await target.exercises.getById('seed-barbell-curl'))?.movementPattern).toBe(
        'isolation',
      );
      const custom = snap.exercises.find((e) => e.isCustom)!;
      expect(custom.movementPattern).toBe('isolation');
      expect('accessoriesChosen' in custom).toBe(false);
      for (const w of snap.workouts) expect('accessoriesTracked' in w).toBe(false);
      // The sets are still there, untouched.
      expect(snap.workoutSets).toHaveLength(file.data.workoutSets.length);
    });

    it('a v6 file whose catalog exercises lack movementPattern gets the catalog one', async () => {
      const { file, targetServices, target } = await exported();
      for (const e of file.data.exercises)
        delete (e as { movementPattern?: string }).movementPattern;
      await targetServices.importAllData(file);
      expect((await target.exercises.getById('seed-pull-up'))?.movementPattern).toBe('pull');
    });

    it('a file newer than the current version is rejected', async () => {
      const { file, targetServices } = await exported();
      await expect(
        targetServices.importAllData({ ...file, version: EXPORT_VERSION + 1 }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  it('keeps the device hints and never takes them from the file', async () => {
    const { file, target, targetServices } = await exported();
    await target.settings.update({ hintsSeen: { swipeSet: true } });
    file.data.settings.hintsSeen = { swipeSet: false, swipeWorkout: true, swipeTease: true };
    await targetServices.importAllData(file);
    expect((await target.settings.get()).hintsSeen).toEqual({
      swipeSet: true,
      swipeWorkout: false,
      swipeTease: false,
    });
    expect((await target.settings.get()).accessoriesEnabled).toBe(true);
  });
});
