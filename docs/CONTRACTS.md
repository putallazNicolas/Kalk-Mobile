# Contratos

La fuente de verdad son los tipos en `packages/core/src/contracts/` (`entities.ts`, `repositories.ts`,
`services.ts`). Solo el orquestador los modifica, en PRs propios. Si necesitás un cambio, pedilo.

## Convenciones

- ids: strings opacos (UUID v4 generado localmente).
- Fechas: strings ISO 8601 UTC.
- Pesos: siempre en kg. La conversión a lb es de presentación (front).
- Entidades: opcionales ausentes = `undefined` (nunca `null`).
- Patches: clave ausente = no cambiar; `null` = borrar el campo opcional.
- Toda mutación se persiste antes de resolver la promesa (retomar entrenamiento tras cerrar la app).
- `ownerId` y `createdBy` = `LOCAL_USER_ID` (`"local-user"`) en V1; los completa la implementación.
- ids desconocidos → `NotFoundError`; reglas de negocio violadas → `ValidationError`.

## Capas

- `Repositories` (`exercises`, `routines`, `workouts`, `settings`, `backup`): persistencia pura.
  Implementaciones: en memoria (B1) y SQLite (B2) con driver inyectable.
- `DomainServices` (`createDomainServices(repos, { now })`): lógica sobre los repos (B3/B4).
- e1RM: Epley `w × (1 + reps/30)`; con 1 rep, e1RM = peso.

## Exports públicos esperados de `@gym/core`

- Todo `contracts`.
- `createInMemoryRepositories(options?: { seed?: boolean }): Repositories` (B1).
- `createSqliteRepositories(driver)` + adaptador expo-sqlite (B2).
- `createDomainServices` (B3), `EXERCISE_SEED`, `epley`, `kgToLb`/`lbToKg` (B1/B3).
- `MUSCLE_GROUP_LABELS` (es-AR) para la UI.

## v2 · Ajustes UX (2026-11-17)

**Entidades**

- `PlannedExercise`: `repsMode: 'same' | 'perSet'` y `plannedSets: PlannedSet[]` **reemplazan** `sets` + `reps`.
  `PlannedSet = { reps: string }`, con un `load` **reservado y comentado** para la V4 (no se lee ni se escribe en V1).
  Con `repsMode: 'same'` todas las series tienen las mismas reps.
- `PlannedExercise.restSeconds`: entero 0..600, múltiplo de 15. **`0` = "Sin descanso"** (no aparece la barra
  de descanso); sin valor = la app usa su default (2:00).
- `WorkoutExercise.plannedSetReps: string[]`: snapshot de las reps por serie al empezar. Una serie agregada de
  más usa el último valor como placeholder. `plannedSets` (número) y `plannedReps` (resumen) se mantienen.
- `Exercise`: `updatedAt` (obligatorio), `secondaryMuscleGroups?`, `notes?` (cues, se muestran en
  Entrenando), `archived?`. Los campos "(propuesta)" `trackingType` y `unilateral` **no** existen todavía.
- Constantes: `NAME_MAX_LENGTH = 40`, `EXERCISE_NAME_MAX_LENGTH = 60`, `MAX_PLANNED_SETS = 20`,
  `MAX_REST_SECONDS = 600`, `REST_STEP_SECONDS = 15`, `REPS_MODES`.

**Validación (ValidationError)**

- Nombres de rutina y día: `trim()`, no vacíos, máximo 40 caracteres.
- Nombre de ejercicio propio: `trim()`, no vacío, máximo 60.
- Plan: 1..20 series, reps no vacías (se normalizan), con `'same'` todas iguales, descanso según la regla de
  arriba.

**Repos**

- `exercises.list` excluye archivados (salvo `includeArchived`) y acepta `customOnly` (chip "Propios").
  `getById`/`getByIds` devuelven también archivados (el historial los necesita).
- `exercises.update` (con los campos nuevos, sube `updatedAt`) y **`exercises.archive`**. `exercises.delete`
  de un ejercicio propio ya usado **lo archiva** y devuelve `'archived'`; si no se usó, lo borra y devuelve
  `'deleted'`. Los del catálogo no se editan, archivan ni borran.
- `NewPlannedExerciseInput` y `PlannedExercisePatch` usan `repsMode` / `plannedSets`. Default: 3 × "10".
- `NewWorkoutInput.exercises[].plannedSetReps`.

**Export/import**: `EXPORT_VERSION = 2`. `importAllData` sigue aceptando archivos v1 y los convierte (misma
regla que la migración).

**Migración de datos (SQLite)**: cada `PlannedExercise` existente pasa a `repsMode = 'same'` y `plannedSets` =
`sets` copias de `reps`. Un `restSeconds` viejo que no sea múltiplo de 15 se redondea al múltiplo más cercano
(y se limita a 600). Cada `WorkoutExercise` existente recibe `plannedSetReps` = `plannedSets` copias de
`plannedReps`. Cada `Exercise` recibe `updatedAt = createdAt`. Nada de lo cargado se pierde.

**Helpers que exporta `@gym/core`** (puros, para que front y back usen la misma regla)

- `normalizeReps(input: string): string` — trim, mayúsculas, sin espacios alrededor de "-" ("8 - 10" → "8-10").
- `plannedRepsToNumber(reps: string): number | null` — número si `reps` es un entero (`"10"` → 10); `null` para
  rangos y AMRAP. Es la regla del ✓: con `null` la serie no se completa sola.
- `summarizePlannedSets(pe)` — "4 × 8-10" (igual en todas) o "5 · 3 · 1 · AMRAP" (por serie).
- `plannedRepsForSet(plannedSetReps, setIndex)` — reps planificadas de una serie (repite la última si sobra).

## v3 · Flexibilidad (2026-11-25)

Diseño: `design/S6-Notas-Flexibilidad.dc.html` §3–§5.

- **`Workout`:** `kind: 'routine' | 'free'`; `name` (antes `dayNameSnapshot`: en rutina, el nombre del día; en
  libre, `FREE_WORKOUT_DEFAULT_NAME` hasta finalizar y después "Libre · Piernas", editable, máximo
  `WORKOUT_NAME_MAX_LENGTH`); `planSnapshot?: PlanSnapshotItem[]` (`plannedExerciseId`, `exerciseId`,
  `order`, `sets`, copiado al empezar); `planChangeDecision?: 'applied' | 'kept'`; `deletedAt?` (borrado
  suave). `routineId`/`dayId` siguen opcionales (`undefined` = libre).
- **`WorkoutExercise`:** `origin: 'planned' | 'added'` (AGREGADO) y `plannedExerciseId?`. `order` editable.
- **`WorkoutSet`:** `source: 'planned' | 'added'` (AGREGADA).
- **`Settings`:** `restNotifications: 'unasked' | 'on' | 'off'` (default `'unasked'`).
- **`WorkoutRepo`:** `delete` pasa a `discard` (solo en curso, borrado físico: nunca llegó al historial);
  `softDelete` / `restore` (finalizados); `update` acepta `name` y `planChangeDecision`;
  `addWorkoutExercises(workoutId, inputs, { afterOrder })`, `removeWorkoutExercise`,
  `reorderWorkoutExercises`; `addSet` crea con `source: 'added'`. **Ningún método ve los borrados** salvo
  `restore`: listas, historial, récords, progreso y stats los filtran.
- **Servicios:** `startFreeWorkout`, `addExercisesToWorkout` (después del actual), `finishWorkout` pone el
  nombre automático del libre, `getPlanChanges` / `applyPlanChanges` / `keepPlan` (card "Actualizar
  <día>"), `getDeletionImpact` (récords que vuelven al anterior).
- **Récords:** se calculan, no se guardan (ya era así): al borrar un entreno, el récord vuelve solo al
  anterior.
- **Export v3:** con los campos nuevos y sin los entrenos borrados. Importa v1, v2 y v3.
- **Migración SQLite:** los entrenos existentes quedan `kind = 'routine'`, `name = day_name_snapshot`, sin
  `planSnapshot` (no hay diff hacia atrás); sus ejercicios `origin = 'planned'`; sus series
  `source = 'planned'`. Ningún resultado cambia.

## v4 · En el gym (2026-11-28)

Diseño: `design/S7-Notas-Gym.dc.html` §3–§4.

- **`Exercise`:** `trackingType: 'reps' | 'time'` (todo lo anterior es `'reps'`) y `usesLoad?` (solo en
  `'time'`: la serie por tiempo también guarda kg). `NewExerciseInput` los acepta.
- **`PlannedSet`:** `durationSeconds?` (5–600, de a 5) en los ejercicios por tiempo. `reps` sigue siendo
  `string`: en los de tiempo va `""` (así el código y los archivos viejos siguen andando).
- **`WorkoutExercise`:** `plannedSetDurations?` (copia al empezar, como `plannedSetReps`).
- **`WorkoutSet`:** `durationSeconds?` (1–3600). En los de tiempo `reps` va vacío y `weightKg` solo si
  `usesLoad`.
- **Constantes:** `TRACKING_TYPES`, `SET_DURATION_MAX_SECONDS`, `PLANNED_DURATION_MIN/MAX_SECONDS`,
  `DURATION_STEP_SECONDS`, `DEFAULT_SET_DURATION_SECONDS` (30).
- **Servicios:** `addExercisesToWorkout` arranca con las series de la última vez (1 si es nuevo);
  `completeSet` acepta `durationSeconds`; `getRecentExercises(limit)`, `getRepeatableFreeWorkouts(limit)`,
  `repeatFreeWorkout`, `countCompletedSets`, `changeTrackingType` (convierte el historial, también en el
  catálogo).
- **Récords de tiempo** (`PersonalRecordType` suma `'time'`, `BestTimeSet`): sin peso, el mayor tiempo; con
  peso, nadie antes con ≥ peso y ≥ tiempo. El volumen solo suma series de reps; el Resumen suma
  `timedSecondsTotal` ("En series por tiempo"). `ExerciseProgressPoint.bestTimeSet`,
  `DeletionImpactRecord.previousTime`.
- **Export v4.** Importa v1–v4; una fila inválida se informa (`ImportResult.skipped`) y se saltea.
- **Migración SQLite:** columnas nuevas opcionales, `trackingType = 'reps'` para todo lo existente; el seed
  pasa a tiempo solo los ejercicios sin series registradas e inserta los que faltan.

## v5 · Superseries y circuitos (2026-11-29)

Diseño: `design/S8-Notas-Superseries.dc.html` §2, §4 y §5.

- **`PlannedGroup`** (`id`, `dayId`, `restBetweenExercisesSeconds`, `restBetweenRoundsSeconds`, `createdAt`,
  `updatedAt`, `deletedAt?`) y **`PlannedExercise.groupId?`**. **`WorkoutGroup`** (igual, con `workoutId` y
  `plannedGroupId?`: vacío = armado en el gym) y **`WorkoutExercise.groupId?`**. `WorkoutSet` no cambia: la vuelta de
  una serie es su `setIndex`. **`Workout.planGroupsSnapshot?`** (grupos del día al empezar, para el diff).
- **Constantes:** `MIN_GROUP_SIZE` 2, `MAX_GROUP_SIZE` 6, `DEFAULT_REST_BETWEEN_EXERCISES_SECONDS` 60,
  `DEFAULT_REST_BETWEEN_ROUNDS_SECONDS` 180.
- **Repos:** `RoutineDayDetail.groups`, `WorkoutDetail.groups`; `create/update/addTo/removeFrom/delete/restore
PlannedGroup`; `create/update/addTo/removeFrom/delete WorkoutGroup`; `NewWorkoutInput.groups` + `groupIndex`;
  `DataSnapshot.plannedGroups/workoutGroups`. Reglas: 2 a 6 miembros, **seguidos** en `order`, "mínimo dos" (un
  grupo con uno se disuelve solo), reordenar que parte un grupo se rechaza.
- **Derivado, nunca guardado:** letras A/B, A1/A2, SUPERSERIE/CIRCUITO (`GroupKind`), vuelta actual y el orden de
  ejecución: **`executionOrder(workout, { defaultRestSeconds })`** (función pura, `ExecutionStep` con `restAfter:
{ seconds, reason: 'set' | 'exercise' | 'round' }`).
- **Servicios:** `PlanChangeItem` suma `groupAdded`, `groupRemoved`, `groupRestsChanged`, `groupMembersChanged`;
  `applyPlanChanges` los aplica. `WorkoutSummary.groups` y `groupId/groupLabel` en cada ejercicio. Récords: por
  ejercicio, como siempre.
- **Export v5** (`plannedGroups`, `workoutGroups`, `groupId`, `planGroupsSnapshot`). Importa v1–v5; un grupo que no
  cuadra se desagrupa y se informa.
- **Migración SQLite:** dos tablas nuevas y dos columnas `groupId` vacías. Nada existente cambia.

### Pensado para la sincronización (V2)

- Ids de grupo generados en el teléfono (UUID, como el resto): dos dispositivos sin conexión no chocan.
- La pertenencia vive en el ejercicio (`groupId`), no en una lista dentro del grupo: cada ejercicio se resuelve por
  su propio `updatedAt` y no hay listas que fusionar.
- Al leer se aplican "mínimo dos" y "miembros seguidos": una fusión rara nunca deja un estado imposible (un grupo
  con un miembro se lee como disuelto).
- Borrar un grupo deja `deletedAt` (tombstone, no se purga) para que no reaparezca; el export y el backup los
  incluyen.

## Historial de cambios

- v1 (M0): contrato inicial. Agregados respecto del brief: `WorkoutExercise.skipped`, `restSeconds` y
  `notes` (snapshot), `Settings.restTimerEnabled`, `BackupRepo`, `Routine.updatedAt` ya estaba.
- v2 (Ajustes UX, 2026-11-17): plan por serie (`repsMode`, `plannedSets`), `plannedSetReps`, ejercicios
  editables/archivables, export v2.
