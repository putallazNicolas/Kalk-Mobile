import type { ExportPayload, Repositories } from './contracts';
import { createInMemoryRepositories } from './memory';
import { normalizePlan } from './plan';
import { createDomainServices } from './services';
import { createSqliteRepositories } from './sqlite';
import { createSqlJsDriver } from './testing/sqlJsDriver';
import { convertPlannedSets } from './trackingConversion';

describe('PlannedSet.weightKg', () => {
  it('normalizePlan keeps a finite weight >= 0 and drops anything else', () => {
    const { plannedSets } = normalizePlan({
      repsMode: 'perSet',
      plannedSets: [
        { reps: '5', weightKg: 100 },
        { reps: '5', weightKg: 0 },
        { reps: '5', weightKg: -1 },
        { reps: '5', weightKg: Number.NaN },
        { reps: '5', weightKg: '100' },
        { reps: '5' },
      ],
    });
    expect(plannedSets).toEqual([
      { reps: '5', weightKg: 100 },
      { reps: '5', weightKg: 0 },
      { reps: '5' },
      { reps: '5' },
      { reps: '5' },
      { reps: '5' },
    ]);
  });

  it('keeps it on timed sets, and "same" ignores weights when comparing sets', () => {
    expect(
      normalizePlan(
        { repsMode: 'same', plannedSets: [{ durationSeconds: 30, weightKg: 10 }] },
        'time',
      ).plannedSets,
    ).toEqual([{ reps: '', durationSeconds: 30, weightKg: 10 }]);
    expect(
      normalizePlan({
        repsMode: 'same',
        plannedSets: [
          { reps: '5', weightKg: 100 },
          { reps: '5', weightKg: 110 },
        ],
      }).plannedSets,
    ).toHaveLength(2);
  });

  it('survives a change of tracking type', () => {
    expect(convertPlannedSets([{ reps: '30', weightKg: 20 }], 'time')).toEqual([
      { reps: '', durationSeconds: 30, weightKg: 20 },
    ]);
    expect(convertPlannedSets([{ reps: '', durationSeconds: 45, weightKg: 20 }], 'reps')).toEqual([
      { reps: '45', weightKg: 20 },
    ]);
  });

  describe.each([
    ['in-memory', async () => createInMemoryRepositories()],
    ['sqlite', async () => createSqliteRepositories(await createSqlJsDriver())],
  ] as [string, () => Promise<Repositories>][])('%s', (_name, make) => {
    it('stores it, reads it back and keeps it through export and import', async () => {
      const repos = await make();
      const routine = await repos.routines.create({ name: 'R' });
      const day = await repos.routines.addDay(routine.id, { name: 'D' });
      const [planned] = await repos.routines.addPlannedExercises(day.id, [
        {
          exerciseId: 'seed-squat',
          repsMode: 'perSet',
          plannedSets: [
            { reps: '5', weightKg: 100 },
            { reps: '3', weightKg: 110 },
          ],
        },
      ]);
      const read = async (r: Repositories) =>
        (await r.routines.getDay(day.id))?.exercises[0]?.plannedSets;
      const expected = [
        { reps: '5', weightKg: 100 },
        { reps: '3', weightKg: 110 },
      ];
      expect(planned?.plannedSets).toEqual(expected);
      expect(await read(repos)).toEqual(expected);

      const updated = await repos.routines.updatePlannedExercise(planned!.id, {
        plannedSets: [{ reps: '5', weightKg: 102.5 }],
        repsMode: 'same',
      });
      expect(updated.plannedSets).toEqual([{ reps: '5', weightKg: 102.5 }]);
      expect(await read(repos)).toEqual([{ reps: '5', weightKg: 102.5 }]);
      await repos.routines.updatePlannedExercise(planned!.id, {
        plannedSets: expected,
        repsMode: 'perSet',
      });

      const file = JSON.parse(
        JSON.stringify(await createDomainServices(repos).exportAllData()),
      ) as ExportPayload;
      const target = await make();
      await createDomainServices(target).importAllData(file);
      expect(await read(target)).toEqual(expected);
    });
  });
});
