# V3 · Plan técnico: profe y alumno

Etapa 1 de la V3, la del piloto: un profe y sus alumnos, todo gratis. El plan para el dueño está en el
artifact "Kalk · V3". Este doc es el técnico. Se apoya en el servidor y la sincronización de la V2
(`docs/V2-PLAN.md`): Worker + D1, `sync_rows` con `owner_id` y `author_id`, y las rutinas con semanas.

**No entra en la V3:** cobro, planes y precios (cerca de la V4), chat, gimnasios (segunda tanda) y UI nueva (llega
con `S12-Profe`).

## 1. Modelo

**Roles por vínculo, no por tipo de cuenta.** Una cuenta es profe de alguien porque tiene un vínculo activo como
`coach`. La misma cuenta puede ser profe de unos y alumna de otros. Un alumno puede tener varios profes.

Tablas nuevas en D1 (migración `0003_coaching.sql`):

| Tabla                 | Columnas clave                                                                                                                  | Para qué                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `users` (+columna)    | `display_name`                                                                                                                  | Nombre que ve la otra parte. Si falta, se usa la parte del email antes de la @. |
| `coach_invites`       | `id`, `coach_id`, `code_hash`, `max_uses`, `uses`, `expires_at`, `revoked_at`, `org_id` (NULL)                                  | Invitación por código o link.                                                   |
| `coach_links`         | `id`, `coach_id`, `student_id`, `status` (`active`/`ended`), `invite_id`, `created_at`, `ended_at`, `ended_by`, `org_id` (NULL) | El vínculo. Único activo por par `(coach_id, student_id)`.                      |
| `invite_responses`    | `invite_id`, `student_id`, `response` (`accepted`/`rejected`), `at`                                                             | Quién aceptó o rechazó cada invitación.                                         |
| `program_assignments` | `id`, `coach_id`, `student_id`, `routine_id`, `source_routine_id`, `version`, `created_at`, `updated_at`, `org_id` (NULL)       | Un programa asignado: una rutina **del alumno** escrita por el profe.           |

**Programa asignado.** Es una rutina más, con sus semanas, días, ejercicios planificados y grupos: el mismo modelo de la
V2. Las filas viven en `sync_rows` con `owner_id` = alumno y `author_id` = profe. El payload lleva `authorId` (el profe)
y `authorName` (su nombre cuando lo escribió). Al alumno le llegan por el pull de siempre y las entrena sin señal.

**Ids de las filas asignadas.** Los arma el servidor, así no chocan con nada:

- La rutina se llama como la asignación: `routine.id = assignment.id` (UUID del servidor).
- Semanas, días, grupos y planificados: `<assignmentId>:<idDelProfe>`. El profe manda los ids de su plantilla; si ya
  vienen con el prefijo (una edición de un programa ya asignado), se dejan como están.
- Ejercicios propios del profe que use el programa: se copian al catálogo del alumno como
  `cx:<studentId>:<coachId>:<exerciseId>` (una copia por profe y alumno, la reusan todos sus programas). Los del
  catálogo de fábrica (`seed-*`) tienen el mismo id en todos los teléfonos y no se copian.

**Comentario.** Entidad nueva de sincronización, `workoutComment`, con `owner_id` = alumno y `author_id` = profe:

```ts
interface WorkoutComment {
  id;
  workoutId;
  authorId;
  authorName;
  text; // 1..1000 caracteres
  createdAt;
  updatedAt;
  readAt?; // readAt lo pone el alumno
  deletedAt?;
}
```

No es una fila "de historial" (no es `WORKOUT_SCOPED`): así el teléfono vacío baja todos los comentarios en el
bootstrap, aunque el entreno quede como resumen.

## 2. Permisos

Regla general: **el profe nunca escribe por `/sync/push`.** Escribe solo por `/coach/*`, y cada endpoint
comprueba que tenga un vínculo activo con ese alumno (`canCoach(coach, student)`). Por `/sync/push` cada uno escribe
solo sus filas, como en la V2, con una excepción: las filas que escribió otro.

**Filas escritas por otro** (`author_id` ≠ `owner_id`): el dueño solo puede cambiar sus campos propios. El resto lo
rechaza el servidor con `reason: "read_only"`, y la respuesta trae la fila del servidor (`current`) para que el
teléfono la restaure.

| Entidad                                                                               | Campos que sí cambia el alumno |
| ------------------------------------------------------------------------------------- | ------------------------------ |
| `routine` asignada                                                                    | `isActive`, `archived`         |
| `workoutComment`                                                                      | `readAt`                       |
| todo lo demás del programa (semanas, días, planificados, grupos, ejercicios copiados) | ninguno, ni borrar             |

| Quién                                 | Lee                                                                                                                                                        | Escribe                                                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alumno                                | Todas sus filas, incluidos los programas asignados y los comentarios (pull).                                                                               | Sus filas. Del programa asignado, solo activar y archivar. De los comentarios, solo marcarlos leídos. Sus entrenos, completos, también los de un programa asignado. |
| Profe con vínculo activo              | Por `/coach/*` y paginado: lista de alumnos, entrenos (resúmenes + "lo que cambió"), récords, progreso, notas del día, sus asignaciones y sus comentarios. | Programas asignados a ese alumno (crear, editar, quitar). Sus comentarios (crear, editar, borrar).                                                                  |
| Profe sin vínculo (o vínculo cortado) | Nada del alumno. `404 not_found`, igual que si no existiera.                                                                                               | Nada.                                                                                                                                                               |
| Otro profe del mismo alumno           | Los entrenos del alumno, sí. Las asignaciones y comentarios del otro profe, no.                                                                            | Solo lo suyo.                                                                                                                                                       |

`404` y no `403`: un profe no puede averiguar si un id de alumno existe.

## 3. Endpoints

Todos con `Authorization: Bearer <access>`. Errores: `{ "error": ApiErrorCode }`. Tipos en
`packages/core/src/contracts/coach.ts`.

### Perfil

```http
PUT /me/profile            {"displayName":"Lucía"}          → 200 {"displayName":"Lucía"}
```

### Invitaciones y vínculos (PR 2)

```http
POST /coach/invites        {"maxUses":1,"expiresInDays":7}
→ 201 {"id":"…","code":"K7QM-4TZP","url":"https://kalk.com.ar/i/K7QM4TZP","maxUses":1,"uses":0,"expiresAt":"…"}

GET  /coach/invites        → 200 {"invites":[{…sin code…}]}        # solo las del profe
DELETE /coach/invites/:id  → 204                                   # revocar

GET  /invites/K7QM4TZP     → 200 {"coach":{"displayName":"Lucía"},"expiresAt":"…"}   # vista previa
POST /invites/K7QM4TZP/accept → 200 {"link":{"id":"…","coach":{…},"status":"active",…}}
POST /invites/K7QM4TZP/reject → 204
# Código inválido, vencido, revocado o sin usos: 404 not_found (los cuatro iguales).

GET  /links                → 200 {"asCoach":[…],"asStudent":[…]}   # solo activos
DELETE /links/:id          → 204                                   # cortar, desde cualquiera de los dos lados
```

- **Código:** 8 caracteres de un alfabeto sin ambiguos (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`, 31⁸ ≈ 8,5 × 10¹¹), se muestra
  como `K7QM-4TZP` y se acepta con o sin guion, en mayúsculas o minúsculas. En la base solo queda su hash.
- **Link:** `SITE_URL/i/<code>` (variable `SITE_URL`, nunca escrita a mano). Por ahora la página muestra el código y
  cómo cargarlo en la app. Con la app propia, el link abre la app (universal link / app link).
- **Vencimiento:** 7 días por defecto, máximo 30. **Usos:** `maxUses` de 1 a 50, 1 por defecto (personal). Para una
  clase entera, el profe pide una de varios usos.
- **Límite de pedidos:** `GET /invites/:code` y `accept`/`reject` cuentan en `rate_limits`: 10 por cuenta y 30 por IP cada
  15 minutos (lo mismo que el login). Pasado el límite: `429 rate_limited`. Con 8,5 × 10¹¹ códigos posibles y 30
  intentos cada 15 minutos, adivinar uno no es práctico.
- No se puede aceptar una invitación propia (`400 invalid_request`). Aceptar con un vínculo ya activo no consume un uso y
  devuelve el vínculo existente.

### Programas asignados (PR 3)

```http
POST /coach/assignments
{"studentIds":["u1","u2"],"sourceRoutineId":"r-plantilla","program":{…ProgramDoc…}}
→ 201 {"assignments":[{"id":"a1","studentId":"u1","routineId":"a1","version":1},…]}

GET  /coach/students/:studentId/assignments → 200 {"assignments":[…]}
GET  /coach/assignments/:id                 → 200 {"assignment":{…},"program":{…ProgramDoc…}}
PUT  /coach/assignments/:id  {"baseVersion":1,"program":{…}}  → 200 {"assignment":{…,"version":2}}
                                                            → 409 version_conflict (otra pestaña lo cambió)
DELETE /coach/assignments/:id                → 204           # quita el programa al alumno
```

`ProgramDoc` es el árbol completo de una rutina: nombre, semanas → días → grupos y planificados, más los ejercicios
propios del profe que use. "Copiar a varios alumnos" es el mismo `POST` con varios `studentIds`: una asignación y una
copia por alumno, independientes. "Ajustar uno" es un `PUT` sobre la asignación de ese alumno.

### Seguimiento (PR 4)

```http
GET /coach/students?since=2026-12-08T03:00:00Z
→ 200 {"students":[{"studentId":"u1","displayName":"Juan","email":"juan@…","linkId":"…",
        "lastWorkoutAt":"…","workoutsSince":2}]}
# since: inicio de "esta semana", lo calcula el cliente con su zona horaria.

GET /coach/students/:id/workouts?cursor=…&limit=20
→ 200 {"workouts":[{"digest":{…WorkoutDigest…},"planDiff":{…}|null,"notes":"…","comments":[…]}],
       "cursor":"…","hasMore":true}

GET /coach/students/:id/workouts/:workoutId   → 200 {filas completas del entreno + planDiff + comments}
GET /coach/students/:id/records               → 200 {"records":[…]}   # de los resúmenes, con @gym/core
GET /coach/students/:id/progress?exerciseId=… → 200 {"points":[…]}    # e1RM por entreno, de los resúmenes

POST   /coach/workouts/:workoutId/comments {"text":"Bien esa última serie"} → 201 {"comment":{…}}
PATCH  /coach/comments/:id {"text":"…"}  → 200
DELETE /coach/comments/:id               → 204
```

El alumno no tiene endpoints nuevos para los comentarios: le llegan por el pull, y marcarlos leídos es un push normal de
`readAt`.

## 4. Cómo baja un programa asignado y qué pasa cuando el profe lo edita

1. El profe asigna (`POST /coach/assignments`). El servidor arma las filas, con los ids de §1, y las escribe en un batch
   atómico con `owner_id` = alumno y `author_id` = profe. Reserva `server_seq` del **alumno** (`users.seq`, como un push
   suyo), así le aparecen en el próximo pull.
2. Estampa del servidor: `<ahora>#0000@coach:<coachId>`. Si la fila guardada tiene una estampa igual o más nueva (un
   reloj adelantado), sube el contador. La escritura del profe siempre queda como la última.
3. La rutina llega **inactiva**. El alumno la activa desde la app (es uno de sus campos propios).
4. **Edición** (`PUT`): el servidor compara el árbol nuevo con las filas guardadas. Escribe las que cambiaron, deja
   lápidas en las que ya no están y mantiene `isActive` y `archived` como los dejó el alumno. Sube `version`.
5. **Alumno sin señal mientras el profe edita:** entrena la versión vieja. Su entreno guarda el `planSnapshot` y los
   snapshots por ejercicio de esa versión, así que "lo que cambió" se calcula contra lo que tenía cuando entrenó, no
   contra lo nuevo. Al volver la señal, el pull trae la versión nueva. No hay conflicto: el alumno no escribe esas filas.
6. **Quitar** (`DELETE`): lápidas en todo el programa. Los entrenos que ya hizo el alumno quedan: tienen su nombre y
   sus snapshots.

## 5. "Lo que cambió"

El entreno ya guarda todo lo necesario: `planSnapshot` (ejercicios planificados con su orden y series),
`planGroupsSnapshot` y, en cada ejercicio, `origin`, `plannedExerciseId`, `plannedSets`, `plannedSetReps`,
`plannedSetDurations` y `skipped`; en cada serie, `source`. Una función pura de `@gym/core`, `computePlanDiff(workout)`,
lo compara y devuelve:

```ts
interface WorkoutPlanDiff {
  addedExercises: { exerciseId }[]; // origin "added"
  removedExercises: { plannedExerciseId; exerciseId }[]; // en el snapshot y no en el entreno
  skippedExercises: { plannedExerciseId; exerciseId }[];
  swappedExercises: { plannedExerciseId; from; to }[]; // mismo planificado, otro ejercicio
  sets: {
    plannedExerciseId;
    exerciseId;
    added: number;
    missing: number; // series de más o sin hacer
    repsChanged: { setIndex; planned; done }[]; // fuera del rango planificado ("8-10")
    durationChanged: { setIndex; planned; done }[];
  }[];
  reordered: boolean;
  groupsChanged: boolean; // reusa el diff de grupos de planChanges.ts
}
```

Reusa la lógica del "Actualizar <día>" (`services/planChanges.ts`). El servidor la corre al recalcular el resumen del
entreno y la guarda en el `WorkoutDigest` (`WORKOUT_DIGEST_VERSION` 2, campo `planDiff`). Así la ficha del profe la lee
de los resúmenes sin abrir las filas. Los resúmenes viejos se recalculan solos, porque la versión cambió.

Las repeticiones "cambiaron" cuando la hecha cae fuera de lo planificado: fuera del rango (`8-10`) o distinta del número.
`AMRAP` y los textos libres nunca cuentan como cambio. No hay cargas planificadas en la V3, así que el peso no entra en el
diff: el profe ve el peso en el entreno.

## 6. Cortar el vínculo y borrar una cuenta

**Cortar** (`DELETE /links/:id`, desde cualquiera de los dos lados):

- `coach_links.status = 'ended'`. Desde ese momento, `canCoach` da falso: el profe deja de ver los datos del alumno, sus
  asignaciones y sus comentarios (404).
- **Los programas quedan en el teléfono del alumno y pasan a ser suyos:** el servidor reescribe sus filas con
  `author_id` = alumno y `authorId` = alumno en el payload (deja `authorName` para "armado por Lucía"), con estampa y
  `server_seq` nuevos. El teléfono los recibe por el pull y se desbloquean. Las asignaciones se borran.
- Los comentarios quedan en los entrenos del alumno, de solo lectura, con el nombre del profe.
- Las invitaciones del profe siguen activas: volver a vincularse es aceptar otra.

**Borrar la cuenta del alumno** (`DELETE /account`, ya existe): además de lo de la V2, se borran sus vínculos, sus
respuestas a invitaciones y las asignaciones que lo tienen como alumno. Sus filas (programas y comentarios incluidos) se
borran con sus datos. Los profes dejan de verlo.

**Borrar la cuenta del profe:** primero corta todos sus vínculos como profe, con el mismo efecto que arriba (los
programas quedan y pasan a ser de cada alumno). Después borra sus invitaciones y asignaciones, y sigue como en la V2.
Los comentarios del profe quedan en los entrenos de los alumnos con su nombre, porque son filas de cada alumno.

## 7. La vista del profe: con señal y un caché chico

Los datos de los alumnos **no** se sincronizan a la base del profe: se piden a `/coach/*`, paginados. **Caché:** solo en
memoria, mientras la app está abierta: la lista de alumnos y las últimas fichas abiertas, para volver atrás sin esperar.
Se refresca al entrar a cada pantalla y se vacía al cerrar sesión. Sin señal, la vista del profe muestra "Sin señal".
Sin persistir en SQLite, porque son datos de otras personas en el teléfono del profe.

Las **plantillas** del profe son rutinas suyas de siempre (sincronizadas como en la V2): las arma con el mismo armador,
en el teléfono o en el panel web, y las asigna desde ahí.

## 8. Gimnasios después, sin migrar todo

- Las tablas nuevas ya tienen `org_id` (NULL en la V3).
- Llega `orgs(id, name)` y `org_members(org_id, user_id, role: admin|coach)`.
- `canCoach(coach, student)` es la única puerta: suma "admin del gimnasio del alumno" o "profe del gimnasio al que el
  alumno se unió", sin tocar los endpoints.
- Las plantillas compartidas son rutinas con `owner_id` = el gimnasio. `sync_rows` no exige que el dueño sea un
  usuario: los miembros las bajan por un pull del gimnasio.
- Reasignar alumnos es cambiar `coach_id` en el vínculo y en las asignaciones.

## 9. Panel web

- **Dónde:** `app.kalk.com.ar` (variable, como el resto del dominio). Es la misma app de Expo exportada para web y servida
  por un Worker con assets estáticos, como `apps/site`. Va en una etapa posterior.
- **Login:** el mismo de siempre, por código. El API suma CORS solo para el origen del panel (`APP_ORIGIN`). Los tokens
  viven en `localStorage` del panel, con una CSP estricta (sin scripts de terceros) y la misma rotación de refresh de la
  V2. Cada pestaña es un "dispositivo" para la sincronización.
- **Qué hace:** armar plantillas y programas, asignarlos y mirar alumnos. La base del profe en la web es la de
  `expo-sqlite` para web, como en las verificaciones de hoy.

## 10. Avisos desde el servidor (a futuro)

- Tabla `push_tokens(user_id, token, platform, device_id, created_at)` y `POST /me/push-tokens`, cuando exista la app
  propia: Expo Go no recibe avisos remotos en iOS.
- El servidor llama a `notify(userId, event)` donde corresponde: `programAssigned` y `programUpdated` (al alumno),
  `commentAdded` (al alumno) y `workoutFinished` (al profe, cuando un push trae `finishedAt` nuevo). En la V3, `notify` no
  hace nada: queda el lugar.
- El envío va a la API de Expo Push desde una cola del Worker, en lotes, y borra los tokens que Expo marque como
  inválidos.

## 11. Base local (PR 5, migración v10)

- **Bloqueo:** una rutina con `authorId` ≠ la cuenta es de solo lectura, y también sus semanas, días, planificados y
  grupos, y los ejercicios con `authorId` ≠ la cuenta. Los repos tiran `ReadOnlyRoutineError` o `ReadOnlyExerciseError`.
  Sí se puede activar y archivar. Cuando el servidor los "suelta" (§6), llegan con `authorId` = la cuenta y se
  desbloquean solos: el teléfono no necesita conocer los vínculos.
- Tabla `workout_comments`, con triggers de outbox como el resto. Solo `readAt` se escribe desde el teléfono.
- `exercises.author_id`.
- Export/import v10 con lo nuevo; los archivos viejos siguen entrando.
- El motor aplica `current` cuando un push vuelve `read_only`, y saca la fila del outbox.
