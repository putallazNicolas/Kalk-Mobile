import type { Equipment, MovementPattern, MuscleGroup, TrackingType } from '../contracts';

export interface ExerciseSeedItem {
  /** Stable slug. The stored id is `seed-<key>`. */
  key: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  /** Absent = "reps". */
  trackingType?: TrackingType;
  /** "time" exercises that also record a weight (Seed v4: the farmer's walk). */
  usesLoad?: boolean;
  secondaryMuscleGroups?: MuscleGroup[];
  /** v6 (design/S9 §4): decides the accessories it shows by default. */
  movementPattern: MovementPattern;
}

type Row = [key: string, name: string, muscleGroup: MuscleGroup, equipment: Equipment];

/** Exercises that are timed (Seed v4, docs/DECISIONS.md). Everything else is "reps". */
const TIMED: Record<string, { usesLoad?: boolean; secondaryMuscleGroups?: MuscleGroup[] }> = {
  plank: {},
  'farmer-walk': { usesLoad: true },
  'side-plank': {},
  'hollow-hold': {},
  'wall-sit': {},
  'dead-hang': { secondaryMuscleGroups: ['forearms'] },
  'l-sit': {},
};

/**
 * Movement of every catalog exercise (v6). Keys not listed here are "isolation" (curls,
 * extensions, raises, flyes, calves, core, cardio, carries and full-body work).
 */
const PATTERNS: Record<string, MovementPattern> = {
  // push_upper
  'bench-press': 'push_upper',
  'incline-bench-press': 'push_upper',
  'dumbbell-bench-press': 'push_upper',
  'incline-dumbbell-press': 'push_upper',
  'push-up': 'push_upper',
  'overhead-press': 'push_upper',
  'dumbbell-shoulder-press': 'push_upper',
  dips: 'push_upper',
  'close-grip-bench-press': 'push_upper',
  // pull
  'pull-up': 'pull',
  'lat-pulldown': 'pull',
  'barbell-row': 'pull',
  'dumbbell-row': 'pull',
  'seated-cable-row': 'pull',
  't-bar-row': 'pull',
  'dead-hang': 'pull',
  'face-pull': 'pull',
  'upright-row': 'pull',
  // push_lower
  'leg-press': 'push_lower',
  'bulgarian-split-squat': 'push_lower',
  lunge: 'push_lower',
  // squat
  squat: 'squat',
  'front-squat': 'squat',
  'goblet-squat': 'squat',
  'hack-squat': 'squat',
  // hinge
  deadlift: 'hinge',
  'romanian-deadlift': 'hinge',
  'hip-thrust': 'hinge',
  'glute-bridge': 'hinge',
  'good-morning': 'hinge',
  'kettlebell-swing': 'hinge',
};

/** Movement pattern of a catalog exercise by key (the part after `seed-`). */
export function seedMovementPattern(key: string): MovementPattern {
  return PATTERNS[key] ?? 'isolation';
}

const ROWS: Row[] = [
  // chest
  ['bench-press', 'Press banca', 'chest', 'barbell'],
  ['incline-bench-press', 'Press banca inclinado', 'chest', 'barbell'],
  ['dumbbell-bench-press', 'Press con mancuernas', 'chest', 'dumbbell'],
  ['incline-dumbbell-press', 'Press inclinado con mancuernas', 'chest', 'dumbbell'],
  ['chest-fly', 'Aperturas con mancuernas', 'chest', 'dumbbell'],
  ['cable-crossover', 'Cruces en polea', 'chest', 'cable'],
  ['pec-deck', 'Pec deck', 'chest', 'machine'],
  ['push-up', 'Flexiones de brazos', 'chest', 'bodyweight'],
  // back
  ['pull-up', 'Dominadas', 'back', 'bodyweight'],
  ['lat-pulldown', 'Jalón al pecho', 'back', 'cable'],
  ['barbell-row', 'Remo con barra', 'back', 'barbell'],
  ['dumbbell-row', 'Remo con mancuerna', 'back', 'dumbbell'],
  ['seated-cable-row', 'Remo en polea baja', 'back', 'cable'],
  ['t-bar-row', 'Remo en barra T', 'back', 'barbell'],
  ['deadlift', 'Peso muerto', 'back', 'barbell'],
  ['back-extension', 'Hiperextensiones', 'back', 'bodyweight'],
  ['dead-hang', 'Colgado en barra', 'back', 'bodyweight'],
  // shoulders
  ['overhead-press', 'Press militar', 'shoulders', 'barbell'],
  ['dumbbell-shoulder-press', 'Press de hombros con mancuernas', 'shoulders', 'dumbbell'],
  ['lateral-raise', 'Elevaciones laterales', 'shoulders', 'dumbbell'],
  ['front-raise', 'Elevaciones frontales', 'shoulders', 'dumbbell'],
  ['rear-delt-fly', 'Pájaros', 'shoulders', 'dumbbell'],
  ['face-pull', 'Face pull', 'shoulders', 'cable'],
  ['upright-row', 'Remo al mentón', 'shoulders', 'barbell'],
  // biceps
  ['barbell-curl', 'Curl de bíceps con barra', 'biceps', 'barbell'],
  ['dumbbell-curl', 'Curl de bíceps con mancuernas', 'biceps', 'dumbbell'],
  ['hammer-curl', 'Curl martillo', 'biceps', 'dumbbell'],
  ['preacher-curl', 'Curl predicador', 'biceps', 'barbell'],
  ['cable-curl', 'Curl en polea', 'biceps', 'cable'],
  // triceps
  ['dips', 'Fondos', 'triceps', 'bodyweight'],
  ['triceps-pushdown', 'Extensión de tríceps en polea', 'triceps', 'cable'],
  ['skull-crusher', 'Press francés', 'triceps', 'barbell'],
  ['overhead-triceps-extension', 'Extensión de tríceps sobre la cabeza', 'triceps', 'dumbbell'],
  ['close-grip-bench-press', 'Press banca agarre cerrado', 'triceps', 'barbell'],
  // forearms
  ['wrist-curl', 'Curl de muñeca', 'forearms', 'barbell'],
  ['reverse-wrist-curl', 'Curl de muñeca inverso', 'forearms', 'barbell'],
  ['farmer-walk', 'Caminata del granjero', 'forearms', 'dumbbell'],
  // quads
  ['squat', 'Sentadilla', 'quads', 'barbell'],
  ['front-squat', 'Sentadilla frontal', 'quads', 'barbell'],
  ['leg-press', 'Prensa', 'quads', 'machine'],
  ['leg-extension', 'Sillón de cuádriceps', 'quads', 'machine'],
  ['goblet-squat', 'Sentadilla goblet', 'quads', 'kettlebell'],
  ['bulgarian-split-squat', 'Sentadilla búlgara', 'quads', 'dumbbell'],
  ['lunge', 'Zancadas', 'quads', 'dumbbell'],
  ['hack-squat', 'Sentadilla hack', 'quads', 'machine'],
  ['wall-sit', 'Sentadilla isométrica en pared', 'quads', 'bodyweight'],
  // hamstrings
  ['romanian-deadlift', 'Peso muerto rumano', 'hamstrings', 'barbell'],
  ['leg-curl', 'Curl femoral acostado', 'hamstrings', 'machine'],
  ['seated-leg-curl', 'Curl femoral sentado', 'hamstrings', 'machine'],
  ['good-morning', 'Buenos días', 'hamstrings', 'barbell'],
  // glutes
  ['hip-thrust', 'Hip thrust', 'glutes', 'barbell'],
  ['glute-bridge', 'Puente de glúteos', 'glutes', 'bodyweight'],
  ['cable-kickback', 'Patada de glúteo en polea', 'glutes', 'cable'],
  ['hip-abduction', 'Abductores en máquina', 'glutes', 'machine'],
  ['kettlebell-swing', 'Swing con pesa rusa', 'glutes', 'kettlebell'],
  // calves
  ['standing-calf-raise', 'Elevación de talones de pie', 'calves', 'machine'],
  ['seated-calf-raise', 'Elevación de talones sentado', 'calves', 'machine'],
  ['donkey-calf-raise', 'Elevación de talones en prensa', 'calves', 'machine'],
  // core
  ['plank', 'Plancha', 'core', 'bodyweight'],
  ['side-plank', 'Plancha lateral por lado', 'core', 'bodyweight'],
  ['hollow-hold', 'Hollow hold', 'core', 'bodyweight'],
  ['l-sit', 'L-sit', 'core', 'bodyweight'],
  ['crunch', 'Abdominales crunch', 'core', 'bodyweight'],
  ['hanging-leg-raise', 'Elevación de piernas colgado', 'core', 'bodyweight'],
  ['cable-crunch', 'Crunch en polea', 'core', 'cable'],
  ['russian-twist', 'Giro ruso', 'core', 'other'],
  ['ab-wheel', 'Rueda abdominal', 'core', 'other'],
  ['pallof-press', 'Press Pallof', 'core', 'band'],
  // full body
  ['clean-and-press', 'Cargada y press', 'full_body', 'barbell'],
  ['thruster', 'Thruster', 'full_body', 'dumbbell'],
  ['burpee', 'Burpee', 'full_body', 'bodyweight'],
  ['kettlebell-snatch', 'Arranque con pesa rusa', 'full_body', 'kettlebell'],
  // cardio
  ['treadmill', 'Cinta de correr', 'cardio', 'machine'],
  ['stationary-bike', 'Bicicleta fija', 'cardio', 'machine'],
  ['rowing-machine', 'Remo ergómetro', 'cardio', 'machine'],
  ['jump-rope', 'Soga', 'cardio', 'other'],
  ['elliptical', 'Elíptico', 'cardio', 'machine'],
];

export const EXERCISE_SEED: readonly ExerciseSeedItem[] = ROWS.map(
  ([key, name, muscleGroup, equipment]): ExerciseSeedItem => {
    const timed = TIMED[key];
    return {
      key,
      name,
      muscleGroup,
      equipment,
      movementPattern: seedMovementPattern(key),
      ...(timed
        ? {
            trackingType: 'time' as const,
            ...(timed.usesLoad ? { usesLoad: true } : {}),
            ...(timed.secondaryMuscleGroups
              ? { secondaryMuscleGroups: timed.secondaryMuscleGroups }
              : {}),
          }
        : {}),
    };
  },
);

/** The catalog exercises added in Seed v4 (inserted by migration v4 if missing). */
export const SEED_V4_ADDED_KEYS = [
  'side-plank',
  'hollow-hold',
  'wall-sit',
  'dead-hang',
  'l-sit',
] as const;

export const SEED_ID_PREFIX = 'seed-';

export function seedExerciseId(key: string): string {
  return `${SEED_ID_PREFIX}${key}`;
}
