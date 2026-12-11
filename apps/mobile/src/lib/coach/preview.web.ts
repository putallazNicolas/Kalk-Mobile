import type { CoachClient, CoachLink, CoachResult, Repositories } from '@gym/core';

/**
 * Web preview only: `?coachdemo=student|coach` fills an empty database with the data of the S12
 * artboards (P6, P7) and, for the coach, a fake coach client with 6 students, to compare those
 * screens against their artboards. Not shipped in native (see `preview.ts`).
 */
const mode: string | null =
  typeof window === 'undefined'
    ? null
    : new URLSearchParams(window.location.search).get('coachdemo');

const ok = <T>(value: T): CoachResult<T> => ({ ok: true, value });
const offline = async (): Promise<CoachResult<never>> => ({ ok: false, reason: 'offline' });

const STUDENTS: [string, string, string | undefined][] = [
  ['Juan Pérez', 'juan@example.com', 'Fuerza 4 días'],
  ['Tomás Sosa', 'tomas@example.com', 'Fuerza 4 días'],
  ['Lautaro Benítez', 'lautaro@example.com', undefined],
  ['María Fernanda González Rodríguez', 'mafe@example.com', 'Hipertrofia'],
  ['Camila Ruiz', 'camila@example.com', 'Full body'],
  ['Ana Vega', 'ana@example.com', undefined],
];

function demoClient(): CoachClient {
  const never = Object.fromEntries(
    [
      'setProfile',
      'createInvite',
      'listInvites',
      'renewInvite',
      'cancelInvite',
      'previewInvite',
      'acceptInvite',
      'rejectInvite',
      'cutLink',
      'getAssignment',
      'updateAssignment',
      'deleteAssignment',
      'students',
      'workouts',
      'workout',
      'routines',
      'exercises',
      'records',
      'progress',
      'createComment',
      'editComment',
      'deleteComment',
    ].map((n) => [n, offline]),
  ) as unknown as CoachClient;
  const links: CoachLink[] = STUDENTS.map(([displayName, email], i) => ({
    id: `l${i}`,
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    consentAt: '2026-12-01T00:00:00.000Z',
    other: { userId: `u${i}`, displayName, email },
  }));
  return {
    ...never,
    listLinks: async () => ok({ asCoach: links, asStudent: [] }),
    listAssignments: async (id: string) => {
      const program = STUDENTS[Number(id.slice(1))]?.[2];
      return ok({
        assignments: program
          ? [
              {
                id: `a${id}`,
                studentId: id,
                routineId: `a${id}`,
                startWeek: 0,
                name: program,
                version: 1,
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-02T00:00:00.000Z',
              },
            ]
          : [],
      });
    },
    assign: offline,
  };
}

export const previewCoachClient: CoachClient | null = mode === 'coach' ? demoClient() : null;

async function program(repos: Repositories, name: string, days: string[]): Promise<string> {
  const routine = await repos.routines.create({ name });
  for (const day of days) {
    const d = await repos.routines.addDay(routine.id, { name: day });
    await repos.routines.addPlannedExercises(d.id, [
      {
        exerciseId: 'seed-squat',
        plannedSets: [
          { reps: '5', weightKg: 100 },
          { reps: '5', weightKg: 100 },
          { reps: '5', weightKg: 100 },
        ],
      },
      { exerciseId: 'seed-romanian-deadlift' },
    ]);
  }
  return routine.id;
}

export async function seedPreviewCoachData(repos: Repositories): Promise<void> {
  if (mode !== 'student' && mode !== 'coach') return;
  if ((await repos.routines.list({ includeArchived: true })).length > 0) return;
  const days = ['Piernas A', 'Torso A', 'Piernas B', 'Torso B'];
  if (mode === 'coach') {
    await repos.settings.update({ coachMode: true });
    await program(repos, 'Fuerza 4 días', days);
    return;
  }
  const lucia = await program(repos, 'Fuerza 4 días', days);
  const martin = await program(repos, 'Movilidad', ['Cadera', 'Hombros']);
  await program(repos, 'Mi rutina de verano', ['Día 1', 'Día 2', 'Día 3']);
  const faseDos = await program(repos, 'Fuerza 4 días · fase 2', days);
  await repos.routines.setActive(lucia);
  const snapshot = await repos.backup.snapshot();
  const by = (id: string) =>
    id === martin
      ? { authorId: 'coach-2', authorName: 'Martín Gómez' }
      : { authorId: 'coach-1', authorName: 'Lucía Fernández' };
  await repos.backup.restore({
    ...snapshot,
    routines: snapshot.routines.map((r) =>
      [lucia, martin, faseDos].includes(r.id) ? { ...r, ...by(r.id) } : r,
    ),
  });
}
