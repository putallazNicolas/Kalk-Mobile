# V2 · Plan técnico (etapa 1: servidor, login por código y sincronización)

Plan del dueño: <https://claude.ai/artifact/8ZcaAqNyPMZUSqEZnoUggG>. Este documento elige lo que quedó "a confirmar" y
dice cómo se construye. Las decisiones que el dueño tiene que confirmar están marcadas **(a confirmar)** y repetidas en
`docs/DECISIONS.md`.

## 1. Arquitectura

```
Teléfono (Expo Go primero)                    Cloudflare
┌──────────────────────────────┐   HTTPS    ┌───────────────────────────┐    ┌──────────┐
│ expo-sqlite  ← todo se guarda│ ─────────▶ │ Worker (apps/api, Hono)   │ ─▶ │ D1       │
│  primero acá (offline-first) │  push/pull │  /auth/* · /sync/* ·      │    │ (SQLite) │
│ outbox (triggers) + cursor   │ ◀───────── │  /account · /health       │    └──────────┘
│ expo-secure-store: sesión    │            │  Email Service (binding)  │ ─▶ código por email
└──────────────────────────────┘            └───────────────────────────┘
```

- **Workspaces:** `apps/mobile` (app), `packages/core` (contratos, repos, servicios; también los tipos de auth y sync que
  usan los dos lados) y `apps/api` (nuevo, el Worker).
- **El servidor nunca frena un entreno.** Toda escritura va primero a SQLite. La red solo se usa para login, push y pull,
  siempre en segundo plano y con reintentos.

### Librerías (todas la última estable compatible con Workers)

| Parte                 | Elegido                                                                     | Por qué                                                                                                                                                                                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rutas                 | **Hono** 4                                                                  | Chico, nativo de Workers, tipado de punta a punta, middlewares de CORS y errores.                                                                                                                                                                                                                               |
| Base                  | **SQL a mano + migraciones de Wrangler** (`apps/api/migrations/NNNN_*.sql`) | Es el mismo SQLite que el teléfono; pocas tablas; sin ORM no hay otra capa que aprender ni otra dependencia que actualizar. Las consultas van en un módulo `db/` con tipos.                                                                                                                                     |
| Auth                  | **Propia y chica** (≈300 líneas con tests)                                  | Better Auth trae sesiones con cookies, adaptadores y tablas propias pensadas para web; nosotros necesitamos solo código por email + tokens para una app, con reglas exactas (hash, 5 intentos, límites por email e IP, mensaje neutro) y Apple más adelante. Lo propio se lee entero y se prueba caso por caso. |
| Hash y tokens         | **WebCrypto** (`crypto.subtle`, nativo en Workers)                          | HMAC-SHA-256 con un secreto del servidor para los códigos y los tokens guardados. Sin librerías.                                                                                                                                                                                                                |
| IDs                   | **UUID v7** generado en el teléfono                                         | Ordenable por tiempo y sin choques entre teléfonos. Los ids viejos (v4) siguen siendo válidos.                                                                                                                                                                                                                  |
| Tests del API         | **Vitest + `@cloudflare/vitest-pool-workers`**                              | Corre en `workerd` con D1 local real, en CI, sin cuenta de Cloudflare.                                                                                                                                                                                                                                          |
| Sesión en el teléfono | **expo-secure-store**                                                       | Cifrada; anda en Expo Go en iOS y Android.                                                                                                                                                                                                                                                                      |
| Señal                 | **expo-network**                                                            | Anda en Expo Go; avisa cuando vuelve la conexión.                                                                                                                                                                                                                                                               |

## 2. Esquema de tablas del servidor (D1)

```sql
users        (id TEXT PK, email TEXT UNIQUE NOT NULL, created_at, seq INTEGER NOT NULL DEFAULT 0)
identities   (id TEXT PK, user_id → users, provider TEXT /* 'email' | 'apple' */, subject TEXT,
              email TEXT, created_at, UNIQUE(provider, subject))
login_codes  (email TEXT PK, code_hash TEXT, expires_at, attempts INTEGER, created_at)
rate_limits  (key TEXT PK /* 'email:x' | 'ip:y' */, window_start, count)
sessions     (id TEXT PK, user_id → users, refresh_hash TEXT UNIQUE, access_hash TEXT UNIQUE,
              access_expires_at, refresh_expires_at, family_id, revoked_at, created_at)
sync_rows    (entity TEXT, id TEXT, owner_id TEXT, author_id TEXT NULL, payload TEXT /* JSON */,
              updated_at TEXT /* HLC del cliente */, device_id TEXT, deleted_at TEXT NULL,
              server_seq INTEGER, PRIMARY KEY (entity, id))
              INDEX (owner_id, server_seq)
```

- **Un usuario, varias identidades:** hoy solo `email`; "Ingresar con Apple" suma una fila `provider = 'apple'` con el
  mismo `user_id`, vinculada por el email, sin migrar.
- **`sync_rows` es genérica:** guarda cada fila de la app como JSON (`payload`) con sus metadatos. El servidor no necesita
  conocer el detalle de cada entidad: lo valida el contrato de `packages/core`. Agregar una entidad en el futuro no pide
  migración del servidor.
- **Borrar cuenta** es el único borrado físico: `DELETE` de `sync_rows`, `sessions`, `identities`, `login_codes` y `users`
  del usuario, en un solo lote. Repetirlo responde igual (idempotente).

## 3. Login por código

1. `POST /auth/code { email, locale }` → siempre `200 { ok: true }` (mensaje neutro: no dice si el email existe).
   Genera 6 dígitos, guarda `HMAC(secreto, email + código)`, vence en **10 minutos**, borra cualquier código anterior.
   Límite: **5 pedidos por email cada 15 min** y **20 por IP cada 15 min**; pasado el límite, igual `200` neutro pero no
   manda nada.
2. `POST /auth/verify { email, code, deviceId }` → `200 { accessToken, refreshToken, accessExpiresAt, user }` o
   `400 { error: 'invalid_code', reason, attemptsLeft? }` (`AuthVerifyError`: `wrong` con los intentos que quedan; `expired` si venció, se usó o no hay código; `tooManyAttempts` al quinto fallo; ver S11 A3). **Máximo 5 intentos** por
   código; al quinto fallo se borra. Un código correcto se borra al usarse (no se reusa). Si el email no existe, crea el
   usuario y su identidad.
3. **Sesión larga:** access token opaco de **1 hora** + refresh token opaco **rotativo** de **180 días** (cada uso entrega
   uno nuevo y anula el anterior; si llega uno ya usado, se anula toda la familia: alguien lo robó). Ambos se guardan
   hasheados. `POST /auth/refresh { refreshToken }`.
4. **En el teléfono**, los tokens van en `expo-secure-store`. La app **nunca** pide internet para abrir ni para entrenar: con
   una sesión guardada, el usuario está adentro aunque los tokens hayan vencido; si el refresh falla por vencido (180 días
   sin conectarse), la sincronización queda en `error` y pide el código otra vez, sin tocar los datos locales.
5. `POST /auth/logout` anula la sesión. `DELETE /account` borra todo (ver arriba).
6. **Email:** texto simple, en castellano o inglés según `locale`, con el código grande. Remitente en la variable
   `EMAIL_FROM`. Modos (`EMAIL_MODE`):
   - `log` (local y tests): el código va al log del Worker.
   - `reveal` (**solo** el entorno de pruebas desplegado, sin dominio): para los emails de `TEST_EMAILS` (empieza con el
     del dueño), `POST /auth/code` devuelve `{ ok: true, testMode: true, code }`. Con `ENVIRONMENT = "production"` el
     Worker se niega a arrancar en este modo, y un test lo garantiza.
   - `send`: Cloudflare Email Service por el binding `EMAIL`.

## 4. Protocolo de sincronización

Cada fila sincronizable tiene: `id` (UUID del teléfono), `ownerId`, `updatedAt` (reloj del cliente, ver §5),
`deletedAt` (lápida) y, en el servidor, `serverSeq` (creciente por usuario). Entidades: ejercicios, rutinas, semanas,
días, ejercicios planificados, grupos planificados, entrenos, ejercicios del entreno, grupos del entreno, series,
accesorios, accesorios por serie, accesorios por ejercicio y ajustes. Las tablas con clave compuesta usan un id estable
derivado (`<a>:<b>`).

### Push

```http
POST /sync/push
Authorization: Bearer <access>
{ "deviceId": "dev-1", "changes": [
  { "entity": "workoutSet", "id": "0193…a1", "updatedAt": "2026-12-06T14:02:11.120Z#0003@dev-1",
    "deletedAt": null, "payload": { "workoutExerciseId": "0193…77", "setIndex": 0, "weightKg": 60, "reps": 8, … } },
  { "entity": "workout", "id": "0193…55", "updatedAt": "2026-12-06T14:05:00.000Z#0000@dev-1",
    "deletedAt": "2026-12-06T14:05:00.000Z", "payload": null }
] }
```

```json
{
  "results": [
    { "entity": "workoutSet", "id": "0193…a1", "status": "accepted", "serverSeq": 412 },
    { "entity": "workout", "id": "0193…55", "status": "stale", "serverSeq": 398 }
  ],
  "serverTime": "2026-12-06T14:05:02.400Z"
}
```

- **Idempotente:** reenviar el mismo lote no duplica nada: la fila ya tiene ese `updatedAt` y responde `accepted` con su
  `serverSeq` actual, sin escribir.
- `stale`: el servidor ya tenía una edición más nueva; el teléfono la recibe en el próximo pull.
- `rejected`: fila ajena (otro `ownerId`) o inválida (contrato); no frena el resto del lote.
- Lotes de hasta **500** cambios; cada lote es una transacción de D1.

### Pull

```http
GET /sync/pull?since=398&limit=500
→ { "changes": [ { "entity": "…", "id": "…", "updatedAt": "…", "deletedAt": null, "payload": { … },
                   "serverSeq": 399 }, … ],
    "nextSince": 897, "hasMore": true }
```

El teléfono guarda `nextSince` como cursor y repite mientras `hasMore`. La primera vez, `since=0` baja todo.

## 5. Conflictos: gana la última edición, por fila

- Cada teléfono sella sus cambios con un **reloj lógico híbrido (HLC)**: `max(reloj del teléfono, último reloj visto del
servidor)` + un contador + el `deviceId` (`"2026-12-06T14:02:11.120Z#0003@dev-1"`). Se comparan como texto.
- **Por qué no solo la hora del teléfono:** un teléfono con la hora adelantada ganaría siempre. **Por qué no el orden de
  llegada:** el que estuvo sin señal en el gym perdería contra cualquier cambio viejo que llegó antes. El HLC respeta el
  momento real de la edición y se corrige con la hora del servidor (`serverTime` en cada respuesta).
- **Tope:** si un sello viene más de **5 minutos** adelantado a la hora del servidor, el servidor lo baja a su hora antes
  de comparar.
- **Empate exacto:** decide el `deviceId` (orden alfabético), así todos los teléfonos llegan al mismo resultado.

**Ejemplo.** El celular A (hora bien) y el B (hora 3 minutos atrasada) están sin señal.
A edita la serie 2 a "62,5 kg × 8" a las 14:00:00 → sello `14:00:00.000#0000@A`.
B cambia la misma serie a "60 kg × 9" a las 14:01:30 reales, pero su reloj dice 13:58:30. B ya había sincronizado hoy y
vio `serverTime` 13:59:50, así que su sello es `max(13:58:30, 13:59:50)` → `13:59:50.000#0001@B`.
Llega primero B (acepta, seq 120) y después A: `14:00:00 > 13:59:50`, **gana A** ("62,5 kg × 8"), aunque B editó
último en tiempo real. Es el costo de un reloj atrasado y es raro (un entreno se hace en un solo teléfono). Con la hora
bien, gana la edición real más nueva.

**Borrado contra edición:** un borrado es una edición más (con `deletedAt`). Si A borra la serie a las 14:10 y B la editó
a las 14:05, queda borrada; si B la editó a las 14:12, vuelve a existir con lo de B.

## 6. Permisos

- Un usuario solo lee y escribe filas con su `ownerId` (= su `user.id`). El servidor **ignora** el `ownerId` del
  payload y pone el del token.
- **V3 (no se construye ahora):** `sync_rows.author_id` y la regla "un autor puede escribir rutinas cuyo dueño es otro"
  entran en una función `canWrite(user, row)` que hoy solo compara `ownerId`.

## 7. Base local

- **Migración v8** (SQLite, versionada, con test sobre una base V1.1 llena):
  - **Outbox con triggers:** `AFTER INSERT/UPDATE/DELETE` en cada tabla sincronizable agregan `(entity, id, changedAt)` a
    `sync_outbox`. Así ningún repo cambia para marcar pendientes, y los borrados físicos de hoy se vuelven lápidas al
    subir. Mientras se aplica un pull, una bandera apaga los triggers (no hay eco).
  - `sync_state`: `deviceId`, `accountId` (vacío hasta el login), cursor `since`, último respaldo, HLC y la cuenta de
    entrenos terminados sin cuenta.
  - **Semanas:** tabla `routine_weeks` (programa → semana → día), una semana por rutina existente, y `weekId` en cada día.
    La app sigue mostrando una sola semana.
  - **`authorId`** en las rutinas (= dueño).
  - El `ownerId` de las filas locales sigue siendo `local-user` hasta el login; al loguear se pasa al id de la cuenta.
- **Export/import v8** con lo nuevo; los archivos viejos siguen entrando.

## 8. Motor de sincronización en el teléfono

- Sincroniza al volver la app al frente, al terminar un entreno y al volver la señal; además, una vez por minuto mientras
  la app está abierta y hay pendientes. Nunca bloquea una escritura local.
- **Primer login:** asigna el `ownerId` a todo, sube en lotes de 500 y guarda el avance (reanudable si se cierra la app).
  Si la cuenta ya tenía datos (otro teléfono), baja todo y se junta sin duplicar (mismos ids; el catálogo de fábrica usa
  ids fijos iguales en todos los teléfonos).
- **Margen sin cuenta:** `FREE_WORKOUTS_WITHOUT_ACCOUNT = 3`. `registroRequerido` = sin cuenta, 3 o más entrenos terminados
  y **con señal**. Sin señal nunca se bloquea: se entrena igual y se pide el registro cuando vuelve la señal.
- **Estado observable:** `todoSubido` / `pendiente` / `sinSeñal` / `error`, con la hora del último respaldo.
- **Cerrar sesión:** avisa si quedan pendientes.

## 9. Teléfono vacío: se baja solo lo último (aprobado el 6 dic, `design/S11` A4)

**Cuándo.** El teléfono no tiene datos de la cuenta (`sync_state.since = 0` con sesión): teléfono nuevo, o después
de cerrar sesión, que vacía el teléfono. Si además tiene datos propios (C-3a), los sube todos y se juntan.

**Qué baja** (`GET /sync/bootstrap`, paginado con `cursor`, solo filas con `server_seq ≤ since`):

- Todo lo que no es historial: ejercicios con su nota fija, rutinas con semanas, días y planificados, accesorios,
  ajustes.
- Los `BOOTSTRAP_FULL_WORKOUTS = 4` entrenos más nuevos (y cualquiera sin terminar) con todas sus filas.
- De cada entreno anterior, solo su fila `workout` y su `WorkoutDigest` (mejor serie, máximos para PR y e1RM,
  volumen, nota de hoy). En el teléfono quedan con `Workout.onlyInAccount` ("solo en la cuenta", la nube).

Después, el pull incremental sigue igual (desde `since`): todo lo nuevo baja completo. Si baja una fila hija de un
entreno "solo en la cuenta" (otro teléfono lo editó), el motor baja ese entreno completo.

**Resumen (`WorkoutDigest`).** Lo calcula una sola función de `@gym/core`, `computeWorkoutDigest`, con la misma
lógica de estadísticas de la app. El Worker la corre cuando cambian las filas de un entreno y guarda el resultado
en `workout_digests`; para agrupar, cada fila de historial viaja con `workoutId`.

**A pedido.** `GET /sync/workouts/<id>` trae un entreno completo. `SyncEngine.downloadWorkout(id)` lo guarda y le
saca la marca. Sin señal: `"offline"` y se sigue viendo el resumen. Un entreno "solo en la cuenta" no se edita
hasta bajarlo (`WorkoutOnlyInAccountError`).

**Subir, se sube siempre todo**: el teléfono nunca descarta lo que no subió. **Cerrar sesión** vacía el teléfono;
con cambios sin subir avisa y no borra nada sin confirmación.

## 10. Qué queda para la etapa 2

Pantallas de cuenta (`S11`), conectar la app al motor, desplegar el Worker (cuando el dueño cargue los secretos), dominio
y emails reales, privacidad, Ingresar con Apple y Live Activity (con la app propia).
