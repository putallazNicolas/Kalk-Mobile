import type { CoachClient, CoachLink, CoachResult, Repositories } from '@gym/core';

/**
 * Web preview only: `?coachdemo=student|coach|coach6` fills an empty database with the data of the S12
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

/** The coach's demo routine: the students who "already have it" point to it. */
let demoRoutineId: string | undefined;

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
                ...(program === 'Fuerza 4 días' && demoRoutineId
                  ? { sourceRoutineId: demoRoutineId }
                  : {}),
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
    routines: async (id: string) => {
      const name = STUDENTS[Number(id.slice(1))]?.[2];
      return ok({
        routines: name
          ? [
              {
                routineId: `r${id}`,
                origin: 'mine' as const,
                isActive: true,
                archived: false,
                editable: true,
                program: { name, weeks: [], exercises: [] },
              },
            ]
          : [],
      });
    },
    assign: offline,
  };
}

const coachDemo = mode === 'coach' || mode === 'coach6';

export const previewCoachClient: CoachClient | null = coachDemo ? demoClient() : null;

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
  if (mode !== 'student' && !coachDemo) return;
  if ((await repos.routines.list({ includeArchived: true })).length > 0) return;
  const days = ['Piernas A', 'Torso A', 'Piernas B', 'Torso B'];
  if (coachDemo) {
    await repos.settings.update({ coachMode: true });
    // `coach6`: six weeks of the same four days, to see the start-week chips of P6.
    const weeks = mode === 'coach6' ? 6 : 1;
    const id = await program(
      repos,
      'Fuerza 4 días',
      Array.from({ length: weeks }, () => days).flat(),
    );
    demoRoutineId = id;
    if (weeks > 1) {
      const snapshot = await repos.backup.snapshot();
      const ordered = snapshot.routineDays.filter((d) => d.routineId === id);
      const made = Array.from({ length: weeks }, (_, order) => ({
        id: `demo-week-${order + 1}`,
        routineId: id,
        order,
      }));
      await repos.backup.restore({
        ...snapshot,
        routineWeeks: [...(snapshot.routineWeeks ?? []).filter((w) => w.routineId !== id), ...made],
        routineDays: snapshot.routineDays.map((d) => {
          const at = ordered.findIndex((o) => o.id === d.id);
          return at < 0 ? d : { ...d, weekId: made[Math.floor(at / days.length)]?.id };
        }),
      });
    }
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
