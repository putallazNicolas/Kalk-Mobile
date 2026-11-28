import { EQUIPMENT, MUSCLE_GROUPS } from '../contracts';
import { EQUIPMENT_LABELS, MUSCLE_GROUP_LABELS } from '../labels';
import { createInMemoryRepositories } from '../memory';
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
});
