import { rememberCoach } from './cutNotice';
import type {
  CoachClient,
  CoachInvite,
  CoachLink,
  CoachResult,
  CoachStudent,
  CoachStudentRoutine,
  CoachWorkoutDetailResponse,
  CoachWorkoutItem,
  ProgramDoc,
  SyncPulledChange,
  WorkoutComment,
  WorkoutDigest,
} from '@gym/core';

/**
 * Web preview only (`?coach=`): a coach API that answers from memory, to draw design/P1 to P3
 * without a server. Never used in a real build (`PREVIEW_COACH` is null there).
 */
const HOUR = 3_600_000;
const ok = <T>(value: T): Promise<CoachResult<T>> => Promise.resolve({ ok: true, value });
const person = (name: string, id: string) => ({
  userId: id,
  displayName: name,
  email: `${id}@mail.com`,
});

function link(id: string, name: string, since: string): CoachLink {
  return { id, status: 'active', createdAt: since, consentAt: since, other: person(name, id) };
}

function invites(kind: string): CoachInvite[] {
  const now = Date.now();
  const mk = (
    i: number,
    status: CoachInvite['status'],
    label: string | undefined,
    code: string,
    leftH: number,
  ): CoachInvite => ({
    id: `inv${i}`,
    ...(label ? { label } : {}),
    code: `KLK-${code}`,
    url: `https://kalk.com.ar/i/KLK${code}`,
    status,
    expiresAt: new Date(now + leftH * HOUR).toISOString(),
    createdAt: new Date(now - 6 * HOUR).toISOString(),
  });
  if (kind === 'vacio') return [];
  if (kind === 'muchas')
    return Array.from({ length: 30 }, (_, i) =>
      mk(
        i,
        (['pending', 'accepted', 'expired'] as const)[i % 3] ?? 'pending',
        i % 4 === 0 ? undefined : `Alumno con un nombre bastante largo número ${i + 1}`,
        `${'ABCDEFGHJK'[i % 10]}${(i % 8) + 2}${(i % 7) + 2}${'MNPQRSTUVW'[i % 10]}`,
        i % 3 === 0 ? 18 : -2,
      ),
    );
  return [
    mk(1, 'pending', 'Juan Pérez', '4829', 18),
    mk(2, 'accepted', 'Camila Rojas', '7HPX', -3),
    mk(3, 'pending', undefined, '2KQM', 0.4),
    mk(4, 'pending', 'Martín', '9TWZ', -1),
  ];
}

const DAY = 86_400_000;
const ago = (days: number, hour = 18) => {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

function students(kind: string): CoachStudent[] {
  const mk = (name: string, since: number, done: number, last: number | null): CoachStudent => ({
    userId: name.toLowerCase().replace(/[^a-z0-9]/g, ''),
    displayName: name,
    email: `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@mail.com`,
    linkId: `l-${name}`,
    linkedAt: ago(since),
    workoutsSince: done,
    ...(last === null ? {} : { lastWorkoutAt: ago(last), lastWorkoutName: 'Piernas A' }),
    // Optional on the wire (an older API omits them): the demo has one unseen workout per student.
    ...(last === null ? { unseenWorkouts: 0 } : { unseenWorkouts: 1 }),
    programName: 'Fuerza 4 días',
    weeklyTarget: 4,
  });
  if (kind === 'seguimiento')
    return [
      mk('Juan Pérez', 60, 3, 0),
      mk('María Fernanda González Rodríguez', 60, 2, 1),
      mk('Tomás Sosa', 45, 2, 2),
      mk('Camila Ruiz', 30, 1, 4),
      mk('Lautaro Benítez', 40, 0, 9),
      { ...mk('Ana Vega', 3, 0, null) },
    ];
  if (kind === 'muchos') {
    const names = [
      'Juan Pérez',
      'María Fernanda González Rodríguez',
      'Tomás Sosa',
      'Camila Ruiz',
      'Rocío Paz',
      'Facundo Díaz',
    ];
    // Varied on purpose (panel table): other programs, a few without one, new and idle students.
    const programs = [
      ['Fuerza 4 días', 4],
      ['Hipertrofia', 3],
      ['Full body', 3],
      ['Programa de fuerza y acondicionamiento de invierno', 5],
    ] as const;
    return Array.from({ length: 30 }, (_, i) => {
      const base =
        i < names.length
          ? mk(names[i] ?? '', 60, [3, 2, 2, 1, 1, 3][i] ?? 0, [0, 1, 2, 4, 3, 1][i] ?? 0)
          : mk(`Alumno número ${i + 1}`, 50, i % 4, i % 7 === 3 ? 9 + i : i % 5);
      const [name, target] = programs[i % programs.length] ?? programs[0];
      const withProgram = { ...base, programName: name, weeklyTarget: target };
      if (i % 11 === 4) {
        const { programName: _p, weeklyTarget: _w, ...rest } = withProgram;
        return rest;
      }
      return i % 13 === 12
        ? (({ lastWorkoutAt: _l, lastWorkoutName: _n, ...rest }) => ({
            ...rest,
            workoutsSince: 0,
            unseenWorkouts: 0,
          }))(withProgram)
        : { ...withProgram, unseenWorkouts: i % 3 };
    });
  }
  if (kind === 'lista') return [mk('Camila Rojas', 60, 1, 2)];
  return [];
}

function program(name: string, days: number, weeks: number): ProgramDoc {
  return {
    name,
    exercises: [],
    weeks: Array.from({ length: weeks }, (_, w) => ({
      id: `w${w}`,
      days: Array.from({ length: days }, (_, d) => ({
        id: `w${w}d${d}`,
        name: `Día ${d + 1}`,
        groups: [],
        exercises: [],
      })),
    })),
  };
}

function routinesOf(kind: string): CoachStudentRoutine[] {
  const base = { editable: false, archived: false };
  const first: CoachStudentRoutine = {
    ...base,
    routineId: 'r1',
    origin: 'mine',
    assignmentId: 'as1',
    isActive: true,
    editable: true,
    program: program(kind === 'seguimiento' ? 'Fuerza 4 días' : 'Hipertrofia', 4, 1),
  };
  return [
    first,
    {
      ...base,
      routineId: 'r2',
      origin: 'otherCoach',
      authorName: 'Martín',
      isActive: false,
      program: program('Hipertrofia', 3, 1),
    },
    {
      ...base,
      routineId: 'r3',
      origin: 'student',
      isActive: false,
      program: program('Mi rutina de verano', 3, 1),
    },
  ];
}

const EXERCISES = [
  { exerciseId: 'e1', name: 'Sentadilla trasera' },
  { exerciseId: 'e2', name: 'Prensa 45°' },
  { exerciseId: 'e3', name: 'Camilla femoral' },
];

function workoutItems(): CoachWorkoutItem[] {
  const digest = (
    id: string,
    name: string,
    days: number,
    sets: number,
    min: number,
  ): WorkoutDigest =>
    ({
      version: 2,
      workoutId: id,
      kind: 'routine',
      name,
      startedAt: ago(days),
      finishedAt: ago(days, 19),
      durationSeconds: min * 60,
      completedSets: sets,
      totalSets: sets,
      volumeKg: 5000,
      timedSecondsTotal: 0,
      exerciseCount: 3,
      accessoriesTracked: false,
      exercises: [],
    }) as WorkoutDigest;
  const diff = (n: number) => ({
    addedExercises: [],
    removedExercises: [],
    skippedExercises: n > 1 ? [{ plannedExerciseId: 'p3', exerciseId: 'e3' }] : [],
    swappedExercises: [],
    sets: [
      {
        plannedExerciseId: 'p1',
        exerciseId: 'e1',
        added: 1,
        missing: 0,
        repsChanged: [],
        durationChanged: [],
        weightChanged: n > 2 ? [{ setIndex: 2, planned: '100', done: '102.5' }] : [],
      },
    ].slice(0, n > 0 ? 1 : 0),
    reordered: false,
    groupsChanged: false,
    asPlanned: n === 0,
  });
  return [
    {
      digest: digest('w1', 'Piernas A', 0, 16, 58),
      planDiff: diff(3),
      outsideProgram: false,
      notes: 'La última estuvo pesada',
      comments: [],
    },
    {
      digest: digest('w2', 'Mi rutina de verano', 3, 12, 45),
      planDiff: null,
      outsideProgram: true,
      comments: [],
    },
    {
      digest: digest('w3', 'Piernas B', 4, 15, 52),
      planDiff: diff(1),
      outsideProgram: false,
      comments: [],
    },
    {
      digest: digest('w4', 'Torso A', 6, 14, 50),
      planDiff: diff(0),
      outsideProgram: false,
      comments: [],
    },
  ];
}

function change(entity: string, id: string, payload: Record<string, unknown>): SyncPulledChange {
  return {
    entity,
    id,
    updatedAt: 'x',
    deletedAt: null,
    payload: { id, ...payload },
    serverSeq: 1,
  } as unknown as SyncPulledChange;
}

function workoutDetail(): CoachWorkoutDetailResponse {
  const set = (
    id: string,
    we: string,
    i: number,
    kg: number,
    reps: number,
    done = true,
    source = 'planned',
  ) =>
    change('workoutSet', id, {
      workoutExerciseId: we,
      setIndex: i,
      source,
      weightKg: kg,
      reps,
      completed: done,
    });
  const ex = (id: string, exerciseId: string, order: number, planned: number, skipped = false) =>
    change('workoutExercise', id, {
      workoutId: 'w1',
      exerciseId,
      order,
      origin: 'planned',
      plannedExerciseId: `p${order + 1}`,
      plannedSets: planned,
      plannedReps: '5',
      plannedSetReps: Array.from({ length: planned }, () => '5'),
      skipped,
    });
  return {
    changes: [
      change('workout', 'w1', {
        name: 'Piernas A',
        startedAt: ago(0),
        finishedAt: ago(0, 19),
        notes: 'La última estuvo pesada',
      }),
      ex('we1', 'e1', 0, 3),
      set('s1', 'we1', 0, 100, 5),
      set('s2', 'we1', 1, 100, 5),
      set('s3', 'we1', 2, 102.5, 4),
      ex('we2', 'e2', 1, 3),
      set('s4', 'we2', 0, 190, 12),
      set('s5', 'we2', 1, 190, 12),
      set('s6', 'we2', 2, 190, 10),
      set('s7', 'we2', 3, 190, 10, true, 'added'),
      ex('we3', 'e3', 2, 1, true),
      set('s8', 'we3', 0, 45, 12, false),
    ],
    planDiff: {
      addedExercises: [],
      removedExercises: [],
      skippedExercises: [{ plannedExerciseId: 'p3', exerciseId: 'e3' }],
      swappedExercises: [],
      sets: [
        {
          plannedExerciseId: 'p1',
          exerciseId: 'e1',
          added: 0,
          missing: 0,
          repsChanged: [{ setIndex: 2, planned: '5', done: '4' }],
          durationChanged: [],
          weightChanged: [{ setIndex: 2, planned: '100', done: '102.5' }],
        },
        {
          plannedExerciseId: 'p2',
          exerciseId: 'e2',
          added: 1,
          missing: 0,
          repsChanged: [],
          durationChanged: [],
          weightChanged: [],
        },
      ],
      reordered: false,
      groupsChanged: false,
      asPlanned: false,
    },
    outsideProgram: false,
    comments: [
      demoComment('demo-c1', 'Bien esa última de sentadilla. Probá 102,5 en las tres el jueves.'),
    ],
  };
}

function demoComment(id: string, text: string): WorkoutComment {
  const at = new Date(Date.now() - 20 * 60_000).toISOString();
  return {
    id,
    workoutId: 'w1',
    authorId: 'coach',
    authorName: 'Lucía Fernández',
    text,
    createdAt: at,
    updatedAt: at,
  };
}

export function createPreviewCoachClient(kind: string): CoachClient {
  const list = invites(kind);
  const down = kind === 'offline';
  const fail = <T>(): Promise<CoachResult<T>> => Promise.resolve({ ok: false, reason: 'offline' });
  const since = '2026-10-08T12:00:00.000Z';
  const list2 = students(kind);
  return withFallback({
    students: () => (down ? fail() : ok({ students: list2 })),
    routines: () => ok({ routines: routinesOf(kind) }),
    exercises: () => ok({ exercises: EXERCISES }),
    records: () =>
      ok({
        records: [
          {
            exerciseId: 'e1',
            maxWeightKg: { value: 102.5, workoutId: 'w1', achievedAt: ago(0) },
            maxE1rmKg: { value: 116, workoutId: 'w1', achievedAt: ago(0) },
          },
          {
            exerciseId: 'e2',
            maxWeightKg: { value: 190, workoutId: 'w1', achievedAt: ago(0) },
            maxE1rmKg: { value: 266, workoutId: 'w1', achievedAt: ago(0) },
          },
        ],
      }),
    progress: () =>
      ok({
        exerciseId: 'e1',
        points: [60, 45, 30, 15, 0].map((d, i) => ({
          workoutId: `w${i}`,
          startedAt: ago(d),
          maxWeightKg: 90 + i * 3,
          maxE1rmKg: 100 + i * 4,
          volumeKg: 3000,
          completedSets: 3,
        })),
      }),
    // The preview accepts every assignment (the dialog's «Asignado» state) and keeps nothing.
    assign: (input) =>
      down
        ? fail()
        : ok({
            assignments: input.studentIds.map((studentId, i) => ({
              id: `as-new-${i}`,
              studentId,
              routineId: `as-new-${i}`,
              ...(input.sourceRoutineId ? { sourceRoutineId: input.sourceRoutineId } : {}),
              startWeek: input.startWeek ?? 0,
              name: input.program.name,
              version: 1,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })),
          }),
    listAssignments: () =>
      ok({
        assignments: [
          {
            id: 'as1',
            studentId: 's',
            routineId: 'r1',
            startWeek: 0,
            name: 'Fuerza 4 días',
            version: 1,
            createdAt: ago(15),
            updatedAt: ago(15),
          },
        ],
      }),
    workouts: () => (down ? fail() : ok({ workouts: workoutItems(), hasMore: false })),
    workout: () => ok(workoutDetail()),
    createComment: (workoutId: string, text: string) =>
      down ? fail() : ok({ comment: { ...demoComment('demo-new', text), workoutId } }),
    deleteComment: () => ok(undefined),
    markWorkoutSeen: (_studentId: string, workoutStartedAt: string) =>
      ok({ lastSeenWorkoutAt: workoutStartedAt }),
    getProfile: () => ok({ displayName: kind === 'alumno' ? 'Juan Pérez' : 'Lucía Fernández' }),
    setProfile: (displayName: string) => ok({ displayName }),
    createInvite: (label?: string) =>
      down
        ? fail<CoachInvite>()
        : ok<CoachInvite>({
            id: 'new',
            ...(label ? { label } : {}),
            code: 'KLK-4829',
            url: 'https://kalk.com.ar/i/KLK4829',
            status: 'pending',
            expiresAt: new Date(Date.now() + 24 * HOUR - 1000).toISOString(),
            createdAt: new Date().toISOString(),
          }),
    listInvites: () => (down ? fail() : ok({ invites: list })),
    renewInvite: () => fail(),
    cancelInvite: () => ok(undefined),
    previewInvite: () =>
      ok({ coach: { displayName: 'Lucía Fernández' }, expiresAt: new Date().toISOString() }),
    acceptInvite: () => ok({ link: link('l1', 'Lucía Fernández', since) }),
    rejectInvite: () => ok(undefined),
    cutLink: () => ok(undefined),
    listLinks: async () => {
      if (kind === 'cortado') {
        // The phone remembered Lucía; the server no longer lists her (she cut the link).
        await rememberCoach({ userId: 'c1', name: 'Lucía Fernández' });
        return ok({ asCoach: [], asStudent: [] });
      }
      if (down) return fail();
      return ok({
        asCoach: kind === 'lista' ? [link('s1', 'Camila Rojas', since)] : [],
        asStudent:
          kind === 'dos'
            ? [
                link('c1', 'Lucía Fernández', since),
                link('c2', 'Martín Gómez', '2026-11-03T12:00:00.000Z'),
              ]
            : kind === 'un-profe' || kind === 'alumno'
              ? [link('c1', 'Lucía Fernández', since)]
              : [],
      });
    },
  } satisfies Partial<CoachClient>);
}

/** Anything the preview does not fake answers «sin señal». */
function withFallback(known: Partial<CoachClient>): CoachClient {
  return new Proxy(known as CoachClient, {
    get: (target, key) =>
      key in target
        ? target[key as keyof CoachClient]
        : () => Promise.resolve({ ok: false, reason: 'offline' }),
  });
}
