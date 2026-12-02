import { EQUIPMENT, MUSCLE_GROUPS } from '../contracts';
import { EQUIPMENT_LABELS, MUSCLE_GROUP_LABELS } from '../labels';
import { createInMemoryRepositories } from '../memory';
import { MOVEMENT_PATTERNS } from '../contracts';
import { ACCESSORY_SEED, buildSeedAccessories, seedAccessoryId } from './accessories';
import { EXERCISE_SEED, seedExerciseId } from './exercises';

describe('exercise seed', () => {
  it('has around 60 exercises with unique keys and names', () => {
    expect(EXERCISE_SEED.length).toBeGreaterThanOrEqual(55);
    expect(new Set(EXERCISE_SEED.map((e) => e.key)).size).toBe(EXERCISE_SEED.length);
    expect(new Set(EXERCISE_SEED.map((e) => e.name)).size).toBe(EXERCISE_SEED.length);
  });

  it('uses slug keys and valid unions, covering every muscle group', () => {
    for (const e of EXERCISE_SEED) {
      expect(e.key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(MUSCLE_GROUPS).toContain(e.muscleGroup);
      expect(EQUIPMENT).toContain(e.equipment);
    }
    for (const group of MUSCLE_GROUPS) {
      expect(EXERCISE_SEED.some((e) => e.muscleGroup === group)).toBe(true);
    }
  });

  it('includes the staple lifts', () => {
    const names = EXERCISE_SEED.map((e) => e.name);
    for (const n of ['Sentadilla', 'Press banca', 'Peso muerto', 'Dominadas', 'Hip thrust']) {
      expect(names).toContain(n);
    }
  });

  it('has Spanish labels for every muscle group and equipment', () => {
    for (const g of MUSCLE_GROUPS) expect(MUSCLE_GROUP_LABELS[g]).toBeTruthy();
    for (const e of EQUIPMENT) expect(EQUIPMENT_LABELS[e]).toBeTruthy();
    expect(MUSCLE_GROUP_LABELS.chest).toBe('Pecho');
    expect(MUSCLE_GROUP_LABELS.quads).toBe('Cuádriceps');
  });

  it('has the timed exercises of Seed v4 (docs/DECISIONS.md) and no other', () => {
    const timed = EXERCISE_SEED.filter((e) => e.trackingType === 'time');
    expect(
      timed.map((e) => [seedExerciseId(e.key), e.name, e.muscleGroup, e.usesLoad === true]).sort(),
    ).toEqual(
      [
        ['seed-plank', 'Plancha', 'core', false],
        ['seed-farmer-walk', 'Caminata del granjero', 'forearms', true],
        ['seed-side-plank', 'Plancha lateral por lado', 'core', false],
        ['seed-hollow-hold', 'Hollow hold', 'core', false],
        ['seed-wall-sit', 'Sentadilla isométrica en pared', 'quads', false],
        ['seed-dead-hang', 'Colgado en barra', 'back', false],
        ['seed-l-sit', 'L-sit', 'core', false],
      ].sort(),
    );
    const newOnes = timed.filter((e) => e.key !== 'plank' && e.key !== 'farmer-walk');
    expect(newOnes.every((e) => e.equipment === 'bodyweight')).toBe(true);
    expect(EXERCISE_SEED.find((e) => e.key === 'dead-hang')?.secondaryMuscleGroups).toEqual([
      'forearms',
    ]);
  });

  it('is what the in-memory repository starts with', async () => {
    const repos = createInMemoryRepositories();
    const all = await repos.exercises.list();
    expect(all).toHaveLength(EXERCISE_SEED.length);
    expect(await repos.exercises.getById('seed-plank')).toMatchObject({ trackingType: 'time' });
    expect(await repos.exercises.getById('seed-farmer-walk')).toMatchObject({
      trackingType: 'time',
      usesLoad: true,
    });
    expect(await repos.exercises.getById('seed-dead-hang')).toMatchObject({
      trackingType: 'time',
      secondaryMuscleGroups: ['forearms'],
    });
    expect(await repos.exercises.getById('seed-squat')).toMatchObject({ trackingType: 'reps' });
    expect('usesLoad' in (await repos.exercises.getById('seed-squat'))!).toBe(false);
  });

  it('gives every catalog exercise a movementPattern (v6)', () => {
    for (const e of EXERCISE_SEED) expect(MOVEMENT_PATTERNS).toContain(e.movementPattern);
    const patternOf = (key: string) => EXERCISE_SEED.find((e) => e.key === key)?.movementPattern;
    const expected: Record<string, string[]> = {
      push_upper: [
        'bench-press',
        'incline-bench-press',
        'dumbbell-bench-press',
        'push-up',
        'dips',
        'overhead-press',
      ],
      pull: ['pull-up', 'lat-pulldown', 'barbell-row', 'seated-cable-row', 'dumbbell-row'],
      push_lower: ['leg-press', 'lunge', 'bulgarian-split-squat'],
      squat: ['squat', 'front-squat', 'goblet-squat', 'hack-squat'],
      hinge: ['deadlift', 'romanian-deadlift', 'hip-thrust', 'good-morning', 'kettlebell-swing'],
      isolation: [
        'dumbbell-curl',
        'barbell-curl',
        'triceps-pushdown',
        'leg-extension',
        'lateral-raise',
        'chest-fly',
        'standing-calf-raise',
        'plank',
        'crunch',
        'treadmill',
      ],
    };
    for (const [pattern, keys] of Object.entries(expected)) {
      for (const key of keys) expect([key, patternOf(key)]).toEqual([key, pattern]);
    }
    // Every pattern is used by the catalog.
    for (const p of MOVEMENT_PATTERNS) {
      expect(EXERCISE_SEED.some((e) => e.movementPattern === p)).toBe(true);
    }
  });

  it('seeds the in-memory repository with the catalog movementPattern', async () => {
    const repos = createInMemoryRepositories();
    expect(await repos.exercises.getById('seed-deadlift')).toMatchObject({
      movementPattern: 'hinge',
    });
    expect(await repos.exercises.getById('seed-dumbbell-curl')).toMatchObject({
      movementPattern: 'isolation',
    });
  });

  it('has the 6 catalog accessories with stable ids, hidden, in order (v6)', async () => {
    const rows = buildSeedAccessories('2026-12-01T10:00:00.000Z');
    expect(rows.map((a) => [a.id, a.seedKey, a.name, a.isVisible, a.isCustom, a.order])).toEqual([
      ['seed-accessory-straps', 'straps', 'Straps', false, false, 0],
      ['seed-accessory-belt', 'belt', 'Cinturón', false, false, 1],
      ['seed-accessory-wrist_wraps', 'wrist_wraps', 'Muñequeras', false, false, 2],
      ['seed-accessory-knee_sleeves', 'knee_sleeves', 'Rodilleras', false, false, 3],
      ['seed-accessory-elbow_sleeves', 'elbow_sleeves', 'Coderas', false, false, 4],
      ['seed-accessory-chalk', 'chalk', 'Magnesio', false, false, 5],
    ]);
    expect(ACCESSORY_SEED.map((a) => [a.key, a.defaultPatterns])).toEqual([
      ['straps', ['pull']],
      ['belt', ['squat', 'hinge']],
      ['wrist_wraps', ['push_upper']],
      ['knee_sleeves', ['push_lower']],
      ['elbow_sleeves', ['push_upper']],
      ['chalk', ['pull']],
    ]);
    expect(seedAccessoryId('belt')).toBe('seed-accessory-belt');
    // They exist even without the exercise catalog.
    const repos = createInMemoryRepositories({ seed: false });
    expect(await repos.accessories.list()).toHaveLength(6);
  });
});
