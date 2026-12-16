# Progreso

## V3 · etapa 3: panel web para profes, listo (2026-12-16)

Panel completo en `main`: login con código, Mis alumnos, ficha del alumno, armador con teclado, asignar con ajuste por alumno,
sin conexión / sesión vencida / vacíos y la pantalla del alumno con QR. Camino W6 probado de punta a punta en Chromium
(`docs/verificacion/panel-final/`).

**Pasos para el dueño:**

1. Desplegar en pruebas: Actions → Deploy panel → `test`; en Cloudflare, dominio personalizado `app-test.kalk.com.ar` en el
   Worker `kalk-panel-test`; volver a desplegar el API de pruebas.
2. Entrar a `app-test.kalk.com.ar` en la compu con la cuenta de profe de prueba (llega un código al mail).
3. Programas → «Programa nuevo»: armar una rutina de 4 días solo con el teclado (Tab y Enter en las celdas, ⌘C / ⌘V para
   copiar entre días, ⌘Z para deshacer).
4. «Asignar a alumnos» → elegir la cuenta de alumno de prueba → ajustar un peso → «Asignar».
5. En el teléfono, con Expo Go y la cuenta de alumno: la rutina aparece; entrenar un día.
6. En la compu: Alumnos → abrir al alumno → ver el entreno y comentarlo (Ctrl / ⌘ + Enter). El comentario llega al teléfono.
7. Probar lo mismo en Safari y Firefox (acá solo hay Chromium) y la lista «Mirar en el navegador del dueño» de
   `docs/verificacion/panel-final/README.md`.
8. Si todo anda: los mismos pasos del 1 con `production`, `kalk-panel` y `app.kalk.com.ar`, más volver a desplegar el API de
   producción.

Consumo de toda la etapa: 2 subagentes (sonnet), reusados en los 7 PR (#147–#153 y este); 0 con opus.

## V3 · etapa 3, PR4 (`feat/panel-asignar`): Asignar con ajuste por alumno (2026-12-16)

`AssignDialog` (programa → alumnos con buscador → tabla de ajuste → «Asignar a N alumnos»), abierta desde /alumnos y desde «Cambiar programa» de la ficha; el armador la abre pasándole `routineId` (export en `components/panel/AssignDialog.tsx`). Lógica pura en `lib/panel/assign.ts` (con tests). Verificación en `docs/verificacion/panel-asignar/` (el diseño es solo texto en S13: sin tablero). Decisiones en DECISIONS (2026-12-16).

- Mirar en el navegador: Tab / Shift+Tab / Enter dentro de la tabla con muchos alumnos (scroll horizontal) y «-10%» en el nombre de un alumno. Pasos para el dueño: ninguno.
- Consumo: 0 subagentes.

## V3 · etapa 3, PR3 (`feat/panel-estados`): estados del panel y pantalla del alumno (2026-12-15)

W5: cartel «Sin conexión» arriba de todo el panel (con «Reintentar»), ventana «Tu sesión venció» sobre lo que se estaba haciendo (mandar código y seguir en el mismo lugar), estados vacíos (alumnos, programas, invitaciones y «Todavía no entrenó» para la ficha) y W-1a: el alumno que entra al panel ve «Tu Kalk está en el teléfono» con un QR (de `EXPO_PUBLIC_SITE_URL`, con `uqr` + `react-native-svg`), «Soy profe» y «Salir». La barra lateral usa el mail o «P» si el profe no tiene nombre; el profe demo ya tiene nombre. Verificación contra W5 en `docs/verificacion/panel-estados/` (1440 contra el diseño, 1024 solo la app: el diseño no tiene tablero a 1024). Decisiones en DECISIONS (`feat/panel-estados`).

- **Cambio de sesión web:** la sesión del panel ahora vive en `sessionStorage` (por pestaña, como el `deviceId`), no en `localStorage`: iniciar sesión en otra pestaña no pisa esta, y al cerrar la pestaña hay que volver a entrar con el código.
- Mirar en el navegador: cortar el wifi con el panel abierto (aparece el cartel y se va al volver), y con la sesión revocada («Cerrar sesión en todos los dispositivos» desde el teléfono) tocar algo del panel: sale «Tu sesión venció».
- Los botones que escriben (invitar, comentar, armador) tienen que usar `useOnline()` (`lib/panel/online.ts`) para deshabilitarse sin conexión: hoy esas pantallas son placeholders; lo hacen los PR de W2/W3/W4. Pasos para el dueño: ninguno.
- Consumo: 0 subagentes.

## V3 · etapa 3, PR1 (`feat/panel-base`): base del panel web (2026-12-15)

Hecho: Worker `apps/panel` (assets del export web, CSP estricta, `no-store`, SPA), workflow manual `deploy-panel.yml`, CORS del API
solo para `APP_ORIGIN`, `WebShell` (sidebar 248 / 72 solo íconos, «Conectado / Sin conexión»), rutas `/alumnos`, `/alumnos/:id`,
`/programas`, `/programas/:id`, `/invitaciones` como placeholders y el login W1 (EmailField/CodeInput, pegar reparte, Enter manda).
Verificación contra W1 en `docs/verificacion/panel-base/`. Decisiones en DECISIONS (2026-12-15, `feat/panel-base`).

**Pasos del dueño (Cloudflare):**

1. Desplegar el panel: Actions → Deploy panel → Run workflow (`production`; antes, si querés probar, `test`).
2. En Cloudflare, agregar `app.kalk.com.ar` como dominio personalizado del Worker `kalk-panel` (y `app-test.kalk.com.ar` para
   `kalk-panel-test`). El código no escribe el dominio: viene de `apps/panel/scripts/build.mjs` y `APP_ORIGIN` del API.
3. Volver a desplegar el API (`kalk-api-test` y `kalk-api-production`) para que lleve la variable `APP_ORIGIN` y el CORS.

Mirar en el navegador: pegar el código con Ctrl V / ⌘ V y la sidebar entre 1024 y 1279.

Consumo: 0 subagentes.

## V3 · etapa 3, PR2 (`feat/panel-alumnos`): lista de alumnos del panel (2026-12-15)

Hecho: `/alumnos` del panel (W2): `WeekStats` (Entrenaron, Sin entrenar 7+ días, Entrenos sin mirar con `unseenWorkouts`), `StudentTable`
(filas de 60, orden P4, toda la fila abre `/alumnos/:id`), chips de filtro, filtro «Programa», buscador con `/`, ↑ ↓ Enter y Esc;
de 1024 a 1279 sin los tres números ni «Estado». `InviteDialog` (520, mismas reglas que P2) con «Copiar mensaje para WhatsApp» y
«Copiar link»; `/invitaciones` es la lista de P2 como página (con botón «Cancelar», sin deslizar). Los contadores de la barra se
actualizan al invitar, renovar o cancelar. Verificación contra W2 en `docs/verificacion/panel-alumnos/`.

Mirar en el navegador: atajos de teclado (`/`, ↑ ↓, Enter, Esc) y el menú «Programa». Sin pasos nuevos para el dueño.

Consumo: 0 subagentes.

## Panel · ficha del alumno (`feat/panel-ficha`, 2026-12-15)

- `apps/mobile/src/app/alumnos/[studentId].tsx` + `components/panel/Profile*.tsx` + `lib/panel/profile.ts`: W3 en tres columnas (≥ 1280) o dos con pestañas (1024–1279), solo lectura salvo comentarios. Verificación en `docs/verificacion/panel-ficha/`. Mirar en el navegador real: ↑ ↓ entre entrenos, Ctrl/⌘ + Enter, menú ⋯. Consumo: 0 subagentes.

## Panel · armador web, lógica (`feat/panel-armador-logica`, 2026-12-15)

- `apps/mobile/src/lib/panel/` (`builder.ts`, `cells.ts`, `clipboard.ts`, con tests): copiar/pegar ejercicio o día, duplicar día y rutina, celdas con Tab/Enter, deshacer (50 pasos) y los avisos de S13. Sin UI todavía; reglas en DECISIONS. Consumo: 0 subagentes.

## Panel · «Entrenos sin mirar», parte del servidor (`feat/panel-visto`, 2026-12-15)

- Migración `apps/api/migrations/0005_workout_seen.sql` (columna `coach_links.last_seen_workout_at`): **la aplica el workflow de deploy**, no hace falta correrla a mano. `POST /coach/students/:id/seen`, `lastSeenWorkoutAt` y `unseenWorkouts` en `GET /coach/students`, `markWorkoutSeen` en el cliente y la llamada al abrir el entreno del alumno (sin otro cambio de UI en el teléfono). Consumo: 0 subagentes.

## Arreglos de uso real (2026-12-15, ya en Expo Go)

**Qué se arregló:** superseries que se desarmaban en un entreno libre (#140), kg en gris en la tabla de superseries
(#139), ✓ directo en ejercicios por tiempo sin pasar por «Empezar» (#142), la V3 sin semanas a la vista (#141) y
dependencias al día (#138).

**Para probar en Expo Go** (cerrá Kalk del todo y abrila de nuevo para que baje la actualización):

1. Entreno libre → agregá 3 ejercicios → agrupá 2 y después sumá el tercero → cargá y tildá series: los 3 siguen juntos
   todo el tiempo, también después de cerrar y abrir la app.
2. En esa superserie, los kg cargados se ven en blanco, igual que las reps (el gris queda para el «anterior»).
3. Agregá una plancha → tocá el ✓ al lado de ▶ sin usar el cronómetro: queda hecha con el tiempo planificado y arranca el
   descanso.
4. Tocá el tiempo de esa plancha y cambialo (por ejemplo 0:50): se guarda; tocar el ✓ verde la vuelve a pendiente.

**Consumo:** 2 subagentes `sonnet`, reusados con SendMessage (superseries; kg en gris + ✓ directo); deps, V3 sin
semanas y la regla de la lista de tareas, el orquestador. Ninguno `opus`.

## ✓ directo en series por tiempo (`feat/tiempo-tilde-directo`, 2026-12-15)

- Junto a ▶ en `TimeSetRow` hay un ✓ que completa con el tiempo planificado (ExerciseBlock y panel de GroupTable); ver DECISIONS. Verificación en `docs/verificacion/tiempo-tilde-directo/`. Mirar en el iPhone: el toque del ✓ junto a ▶ y que el teclado de peso no tape la fila. Consumo: 0 subagentes.

## V3 sin semanas a la vista (`fix/v3-sin-semanas`, 2026-12-15)

Para el dueño: en la V3 las rutinas siguen siendo una semana que se repite. Al asignar ya no aparece «Empieza en la semana», la ficha del alumno no dice «Semana 1 de 1» y la intro del modo profe no habla de semanas; «Esta semana» (quién entrenó estos 7 días) y el «SEMANA» de Hoy quedan. Datos y servidor sin cambios. Consumo: 0 subagentes (orquestador).

## Fix: superserie agrupada (`fix/superseries-agrupado`, 2026-12-15)

Entrenando podía dibujar un ejercicio fuera de su grupo (Desagrupar lo mostraba junto de nuevo): comparaba el `initial`
nuevo solo con el anterior, no con lo que se veía. Ahora compara con la pantalla; «Mover» mueve el grupo entero.
Tests: `groupConsistency.test.tsx` (15, con el caso que fallaba), `lib/reorder.test.ts`. Capturas:
`docs/verificacion/superseries-agrupado/`. **Mirar en el iPhone:** armar una superserie de a poco («Agrupar con…», después
«Agregar al grupo»), sacar uno y volver a agregarlo, y mover un ejercicio suelto al lado de un grupo. Consumo: 0 subagentes.

## V3 · etapa 2, PR5 (`feat/profe-cortar`): dejar y quitar, y el modo profe de punta a punta (2026-12-11)

- Alumno: Perfil → Mis profes → «Dejar» (confirmación) → `DELETE /links/:id`. Profe: ficha → ⋯ → «Quitar alumno»
  (confirmación) → mismo endpoint; vuelve a la lista y limpia el caché de ese alumno. Sin señal lo dice y no hace nada.
- El programa del profe queda como rutina del alumno («antes de Lucía · tuya»); los comentarios se borran por
  tombstones al sincronizar; si cortó el profe, Rutinas muestra un aviso una sola vez (por dispositivo).
- Lista de alumnos con programa, último entreno y meta semanal desde el servidor (sin `/routines` por fila); el gráfico
  usa `bestSetReps`.
- Capturas lado a lado: `docs/verificacion/profe-cortar/`.

**Para probar en Expo Go, de punta a punta (dos cuentas, entorno de pruebas)**

1. Profe: Perfil → «Soy profe» → Invitar → compartí el link `kalk.com.ar/i/…`. El alumno lo abre en el navegador (los
   links que abren la app llegan con la app propia), copia el código y en Kalk va a Perfil → «Tengo un código» → acepta.
2. Profe: Rutinas → ⋯ → «Asignar a alumnos»; el alumno ve la card «Programa nuevo» en Hoy («Empezar a usarlo») y, en
   Rutinas, el programa con «DE LUCÍA …» y candado, sin poder editarlo («Duplicar como rutina mía» sí).
3. Alumno: modo avión, entrená y terminá; al volver la señal el profe lo ve en la ficha (series con punto naranja).
4. Profe: abrí el entreno y comentá; el alumno ve el comentario en Hoy y en el resumen.
5. Alumno: Mis profes → «Dejar» → Rutinas conserva el programa como tuyo, sin candado y sin comentarios.
6. Repetí 1-4 y cortá desde el profe (ficha → ⋯ → «Quitar alumno»): el alumno ve el aviso una vez al sincronizar.
7. Con dos profes, cortá solo uno: el aviso nombra solo al que se fue.
8. Modo avión al cortar: «Sin señal: no pudimos …», y el vínculo sigue.

Consumo de toda la etapa 2: 2 subagentes `sonnet`, reusados con SendMessage (7 PRs: #128–#133 y este); ninguno `opus`.

Arreglos tras la prueba con dos cuentas: «Soy profe» por cuenta (`CoachProvider` relee el ajuste y limpia la memoria del profe al cambiar de cuenta) y el campo de comentario sin temblor (#136). Consumo: 2 subagentes `sonnet` reusados; ninguno `opus`.

**Mirar en el iPhone / Android** (la vista web no lo simula; lista de todo el modo profe):

- Vínculo: hoja `ProfeIntroSheet` nativa (grabber, esquinas), hoja de compartir de WhatsApp, `Share` con el link, el teclado
  sobre «Seguir» de `CodeEntry`, el deslizar de `InviteList` con el dedo.
- Seguimiento: el gesto de volver, el scroll de la ficha con 4 pestañas y el gráfico de Progreso (se ve la cuenta del alumno).
- Asignar: la hoja «Asignar a…» (fondo atenuado, gesto de cerrar), «Listo» del header nativo en «Ajustar para», el teclado
  con la búsqueda, el ⋯ del programa del profe (iOS 26 sin burbuja vacía), «Asignar» con la API real, que «Empezar a usarlo»
  cambie la rutina activa y el texto «Lucía: …» en Entrenando.
- Comentarios: la barra del composer subiendo con el teclado (y con 5 líneas), el toque largo + confirmación de borrar,
  el punto de Hoy.
- Cortar: `Alert.alert` nativo en «Dejar» y «Quitar alumno» (alert de iOS / diálogo Material), el menú ⋯ y el aviso de Rutinas.

Consumo: 0 subagentes.

## V3 · etapa 2, PR4 (`feat/profe-comentarios`): comentarios del profe (2026-12-11)

**Qué quedó hecho** (`apps/mobile/`; diseño S12 CommentComposer / CoachComment, P8)

- **Alumno:** `CoachComment` (avatar 36, «Lucía · hace 20 min», «Nuevo» + borde naranja al 50 %) arriba de las series en el
  detalle del historial y en el Resumen (misma pantalla), varios comentarios en orden; se marcan leídos al mostrarse
  (`comments.markRead`) y la pantalla abierta vuelve a mirar cada 15 s. Hoy: punto naranja + «Lucía comentó» /
  «Lucía y Martín comentaron». «Lucía lo va a ver…» solo en la media hora después de terminar un programa del profe.
- **Profe:** `CommentComposer` (barra fija sobre el teclado, crece hasta 5 líneas, botón redondo de 44, 1.000 caracteres,
  sin señal avisa y guarda el borrador) y `CommentBubble` (toque largo borra el propio, con confirmación), montados en
  `app/alumno/[studentId]/entreno/[workoutId].tsx` entre el encabezado y las series (`WorkoutDiff` recibe `comments`).
  Hook `useWorkoutComments(studentId, workoutId, initial)`: send/edit/remove por el cliente y `cache.invalidate`.
- Verificación: `docs/verificacion/profe-comentarios/` (README con las diferencias).

**Consumo:** 0 subagentes.

## V3 · etapa 2, PR3 (`feat/profe-seguimiento`): seguimiento de alumnos (2026-12-11)

**Qué quedó hecho** (`apps/api`, `packages/core` y `apps/mobile/`; diseño S12 P4 y P5)

- Chico aparte: `GET /me/profile` → `{displayName}` (null hasta que la persona pone nombre) y `getProfile` en el cliente;
  «Tu nombre» solo se pregunta si el servidor no lo tiene (se fue la memoria por teléfono).
- **Mis alumnos (P4):** resumen «8 de 12 alumnos entrenaron» con barra verde, filas con avatar 40, nombre, programa · último
  entreno, puntitos de la semana y «3/4». Orden: menos entrenos esta semana primero y, a igualdad, el que entrenó hace
  más; etiqueta amarilla «N días sin entrenar» desde 7 días y «Nueva» si nunca entrenó. Buscador con más de 10 alumnos.
  Vacío con «+ Invitar alumno». Las invitaciones siguen abajo. Android: título «Alumnos» y botón «+ Invitar».
- **Ficha del alumno (P5):** avatar 52 y nombre en 34 (2 líneas), «Alumno desde…» y «también entrena con X», programa con
  «Semana N de M», tres números (semana, mejor peso, racha) y Entrenos · Rutinas · Progreso · Récords. Entrenos se
  pagina de a 20 («Ver más entrenos»; si la página falla avisa y reintenta sin perder lo que ya estaba). Rutinas: todas,
  con su origen y de solo lectura. Progreso y Récords usan los datos del servidor.
- **Entreno del alumno (WorkoutDiff):** serie por serie con `formatSet`, punto naranja en las que cambiaron y «plan 100 kg × 5»,
  «AGREGÓ», «SALTEÓ» (tachado), «+1 serie», «N cambios respecto del programa» / «Fuera del programa» y la nota del día.
  Sin campo de comentarios todavía (PR4).
- Sin señal: mismas reglas que el PR1 (`useCoachLoad`: lo guardado se marca, nunca se muestra como actual).
- Escondido hasta el PR de asignar y el de quitar: «Cambiar» del programa, el menú ⋯ («Cambiar programa», «Quitar alumno»).
- Tests: mobile `coachFollowUp.test.tsx` (30 alumnos y nombres largos, alumno que nunca entrenó, dos profes, entrenos fuera
  del programa, paginación con error) y `students.test.ts`; api y core, uno cada uno por `/me/profile`.
- Capturas lado a lado en `docs/verificacion/profe-seguimiento/`.

Consumo: 0 subagentes.

## V3 · etapa 2, PR `feat/profe-asignar`: asignar y ver el programa del profe (2026-12-11)

**Hecho:** «Asignar a alumnos» (⋯ de Rutinas, solo con `coachMode`) → elegir alumnos (búsqueda, 30 alumnos, nombres largos)
→ resumen con «Ajustar» por alumno (editor de Armar día sobre una copia, punto naranja, peso por alumno), semana de inicio y «Asignar a N alumnos»; sin señal lo dice y no asigna nada. Lado alumno: insignia «DE LUCÍA» con candado en
Rutinas (secciones «De tus profes» / «Tuyas») y en la rutina, ⋯ con «Editar programa · Solo Lucía» apagado y «Duplicar como
rutina mía», card «Programa nuevo» en Hoy (Ver / Empezar a usarlo) y «ENTRENANDO · DE LUCÍA» con «Lucía: 3 × 5 · 100 kg».
Comparación con P6/P7 en `docs/verificacion/profe-asignar/`.

## V3 · etapa 2, PR1 (`feat/profe-vinculo`): modo profe y vínculo (2026-12-11)

**Qué quedó hecho** (solo `apps/mobile/`; diseño S12 P1 a P3 y «Mis profes» de P9)

- Perfil: grupos «PROFES» (Mis profes, Tengo un código de invitación) y «ENTRENAR A OTROS» (Soy profe, que abre la hoja
  `ProfeIntroSheet` y prende `coachMode`). Con el modo prendido la fila es un switch: apagarlo pide no tener alumnos ni
  invitaciones pendientes y, si no, lo explica (sin señal no se puede comprobar y también lo dice).
- Barra de 5 pestañas (Hoy · Rutinas · Progreso · Alumnos · Perfil) solo con `coachMode`; la barra de Android lleva la
  píldora naranja al 22 %.
- Alumnos (por ahora): vacío con «+ Invitar alumno», alumnos vinculados como filas simples y `InviteList` (estados,
  «Renovar», deslizar para cancelar). La lista completa de alumnos es el PR siguiente.
- `InviteScreen` (nombre opcional, código grande, link del `url` de la invitación, WhatsApp, copiar link y código con el
  aviso «Copiado»), `CodeEntry` (máscara `KLK-0000`), `AcceptInvite` (con cuenta, sin cuenta, con otro profe, vencida) y
  `MyCoaches` (sin «Dejar»: llega con el PR de cortar).
- Sin cuenta, aceptar pasa por A2 → A3 → A4 sin el margen de 3 entrenos y vuelve a la invitación con el código.
- Sin señal: cada pantalla del profe lo dice («Sin señal. Esto es lo último que bajamos, hace 5 min») y nunca muestra lo
  guardado como actual; sin nada guardado, dice que necesita internet y ofrece reintentar.
- Tests: mobile 424 (los nuevos en `src/test/coachFlows.test.tsx` y `coachFormat.test.ts`).

Consumo: 0 subagentes.

## V3 · etapa 1: servidor profe–alumno y datos locales (2026-12-11)

**Qué quedó hecho** (todo en `main`; plan técnico en `docs/V3-PLAN.md`)

- Plan y contratos (#120, ajustados a S12 en #121): roles por vínculo, programas asignados como filas del alumno con autor
  = profe, permisos, sync, "lo que cambió", corte, gimnasios a futuro (`org_id`), panel web y avisos (solo el enganche).
- Vínculos e invitaciones (#121): código `KLK-4829` de un uso que vence en 24 horas, link `kalk.com.ar/i/KLK4829` (el
  dominio sale de `SITE_URL`), renovar y cancelar, aceptar con consentimiento explícito (queda la fecha), rechazar,
  límites por cuenta y por IP, cortar desde los dos lados.
- Página `/i/<código>` del sitio (#123): código grande, «Copiar», "Abrí Kalk → Mis profes → Escribir código"; vencido o
  desconocido lo dice sin datos del profe. **Sin desplegar** (ver abajo).
- Programas asignados (#125): asignar a varios alumnos (una copia cada uno), editar con el alumno sin señal, borrar,
  conflicto de versión; el alumno solo activa o archiva (y marca leídos los comentarios), el resto vuelve `read_only`.
  Probado de punta a punta con el motor de sync real del teléfono.
- Seguimiento (#126): lista de alumnos con último entreno y semana, entrenos paginados con "lo que cambió" y "Fuera del
  programa", rutinas (las del profe editables, las del alumno y de otros profes solo para mirar), récords, progreso y
  comentarios que bajan al alumno.
- "Lo que cambió" en core (#124): `computePlanDiff` y resumen v2, con el peso planificado por serie.
- Datos locales (#122): migración v10, rutinas del profe de solo lectura, comentarios, export v9 compatible, prueba de
  migración desde una base V2 completa.
- Tests: API 143, core 946, mobile 385.

**A confirmar (en palabras simples)**

1. Con dos profes, cada uno ve solo sus comentarios (el alumno ve todos). ¿Querés que un profe vea los del otro?
2. Los ejercicios propios del profe le llegan al alumno sin poder editarlos, ni siquiera la nota fija. ¿Dejamos que el
   alumno escriba su nota?
3. Cada cuenta tiene un nombre visible; si no lo puso, se usa lo que está antes de la @ del email. Profe y alumno ven el
   email del otro.
4. El código de invitación usa números y letras sin las que se confunden. ¿Preferís solo números?
5. Un código vencido que nadie respondió queda reservado hasta que el profe lo renueva o lo cancela.
6. El panel web del profe irá en `app.kalk.com.ar` (se decide al construirlo).

**Lo que tiene que hacer el dueño**

1. Desplegar el sitio: Actions → Deploy site → Run workflow (en `main`). Antes, la API de producción: Actions → Deploy API →
   `production` (aplica las migraciones 0003 y 0004; la de pruebas ya se desplegó sola).
2. Probar `kalk.com.ar/i/KLK1234`: tiene que decir que venció o no existe.
3. Lo del límite por IP del sitio está en la sección siguiente.

**Sigue (etapa 2, S12):** pantallas `feat/profe-vinculo`, `feat/profe-asignar`, `feat/profe-seguimiento`,
`feat/profe-comentarios`, `feat/profe-cortar`, con verificación lado a lado y la lista para probar con dos cuentas.

Consumo: 2 subagentes `sonnet` en toda la etapa (uno para la API y el sitio, otro para datos locales, core y seguimiento),
reusados con SendMessage; ninguno `opus`.

## Sitio: página `/i/<código>` de las invitaciones (`feat/site-invite-page`, 2026-12-11)

**Qué quedó hecho**

- `kalk.com.ar/i/KLK4829` (también `klk-4829` o `4829`): el código grande como `KLK-4829`, botón «Copiar» (script en línea
  con hash en la CSP, sin `unsafe-inline` para scripts) y "Abrí Kalk → Mis profes → Escribir código". Mismo estilo que la home.
- Pregunta `GET /invites/:code/status` a `kalk-api-production` y `kalk-api-test` por service bindings; válida si alguna dice
  que sí. Vencido, cancelado, usado, inexistente o mal escrito: "Este código venció o no existe. Pedile a tu profe uno
  nuevo." (sin código ni datos del profe). Si una API responde 429, 500 o no responde en 3 s: "No pudimos comprobar el
  código", que igual muestra el código para escribirlo.
- `noindex` (meta y `X-Robots-Tag`), `Cache-Control: no-store`, `Referrer-Policy: no-referrer`.
- Capturas (valid, invalid, unknown; 393×852 y 1440×900) en `docs/verificacion/site-invitacion/`.

**Lo que tiene que hacer el dueño (nada se desplegó ni se tocó en el panel)**

1. Desplegar `kalk-api-production` y `kalk-api-test` **antes** de `kalk-site`: los service bindings a un Worker que no existe
   hacen fallar el deploy del sitio.
2. Después de desplegar, comprobar que el límite por IP de la API ve la IP del visitante: el sitio reenvía `CF-Connecting-IP`
   en el pedido del binding, pero eso no se pudo probar en local. Si la API ve la IP del sitio, todos los visitantes
   comparten los 30 pedidos por 15 minutos: avisame y la API pasa a leer un encabezado propio (`X-Kalk-Client-IP`).
3. El límite propio del sitio (`INVITE_LIMITER`, 30 por minuto por IP, `namespace_id` `1001`) lo crea el deploy; no hace falta
   nada en el panel. Si el `namespace_id` choca con otro Worker de la cuenta, cambialo en `apps/site/wrangler.jsonc`.

Consumo: 0 subagentes.

## Sitio: home "próximamente" en `kalk.com.ar` (`feat/site-proximamente`, 2026-12-11)

**Qué quedó hecho**

- La home del Worker `apps/site` es la página "próximamente" de `docs/web-proximamente.md` (doc de marketing v1.1, copiado
  tal cual): textos, colores, Barlow / Barlow Condensed, lockup inline, espaciados y comportamiento en el teléfono.
  `/privacidad` y `/privacy` no cambiaron.
- Los estáticos del zip de marketing (`og-image.png`, `favicon.svg`, `favicon-48.png`, `apple-touch-icon-180.png`) se
  usan tal cual, desde `apps/site/public/`, servidos con Workers static assets por el mismo Worker.
- La URL del sitio (`SITE_URL`) y el contacto (`HELLO_EMAIL`) son variables de `apps/site/wrangler.jsonc`; el año del pie
  se calcula en el servidor.
- Capturas (393×852, 360×800, 1440×900 y con movimiento reducido) en `docs/verificacion/site-proximamente/`.

**Lo que tiene que hacer el dueño: `hola@kalk.com.ar` → tu Gmail**

Mientras no esté hecho, el link `mailto:` de la página está, pero **los emails a `hola@` no le llegan a nadie**.

1. Cloudflare → `kalk.com.ar` → Email → Email Routing → activar (en tu panel: **Email Service › Email Routing**).
2. Aceptar los registros DNS que propone Cloudflare.
3. Crear la dirección `hola` → reenviar a tu Gmail (Routing rules → Create address).
4. Confirmar desde el email que llega a Gmail: mandá uno de prueba a `hola@kalk.com.ar` desde otra cuenta.

**SPF y MX: por qué no choca con los códigos de login (y qué revisar)**

- Recibir (Email Routing) usa los registros **MX** de `kalk.com.ar` y un SPF `v=spf1 include:_spf.mx.cloudflare.net ~all`.
  Mandar los códigos (Email Sending) firma con **DKIM** y usa sus propios registros de rebote, que Cloudflare pone en un
  subdominio. No se pisan: uno es para entrar y el otro para salir.
- El único choque posible es tener **dos** registros `TXT` que empiecen con `v=spf1` en `kalk.com.ar`: con dos, el SPF
  falla para los dos y los códigos pueden ir a spam. Revisalo en **DNS → Records**, filtrando por `TXT`:
  - Si hay uno solo: está bien, no toques nada.
  - Si hay dos: dejá **uno** con todos los `include:` juntos, por ejemplo
    `v=spf1 include:_spf.mx.cloudflare.net include:<el include del otro> ~all`, y borrá el otro.
- No borres los `MX` ni los `DKIM` (`…._domainkey`). El `_dmarc` (`v=DMARC1; p=none;`) va aparte y puede quedar.
- Desde la nube no se pueden leer los registros (el DNS del entorno no los resuelve), así que esta revisión la hacés vos.
  Después de tocar algo, pedí un código en la app para confirmar que siguen llegando.

**Consumo:** 1 subagente (`sonnet`) para la página, los tests y las capturas.

## V2 · Dominio `kalk.com.ar`: emails, producción y privacidad (2026-12-10)

**Qué quedó hecho**

- **Email del código de verdad** (#114): texto + HTML mínimo (código grande, sin imágenes ni links ni recursos remotos),
  en castellano o inglés según el idioma del teléfono (#115). Producción manda desde `codigo@kalk.com.ar`; pruebas sigue
  en modo prueba.
- **Producción desplegada**: migraciones en `kalk-prod` y `kalk-api-production` en
  `https://kalk-api-production.kalk-putallaz.workers.dev`. Verificado con `curl`: `/health` → `production`, y pedir un
  código devuelve solo `{"ok":true}` (sin código ni marca de modo prueba: en producción es imposible). Falta el registro
  de punta a punta: necesita que el envío de emails esté activo (paso 1 de abajo).
- **Dominio como configuración** (#115): `EMAIL_FROM`/`CONTACT_EMAIL` en los `wrangler.jsonc`, `EXPO_PUBLIC_API_URL`
  (`eas.json` producción → `https://api.kalk.com.ar`; Expo Go sigue en pruebas) y `EXPO_PUBLIC_SITE_URL` (A9). Pasar a
  `kalk.fit` es cambiar variables.
- **Política de privacidad** (#116, aprobada por el dueño, se revisa más adelante): Worker aparte `kalk-site` con
  `/privacidad` y `/privacy`, contacto `privacidad@kalk.com.ar` desde la configuración, ya publicado en
  `https://kalk-site.kalk-putallaz.workers.dev/privacidad`. A9 apunta a `kalk.com.ar/privacidad` (anda cuando agregues el
  dominio, paso 2).
- **Pasos para el dueño** en `docs/SETUP-CLOUDFLARE.md` (5 a 7).

**Lo que tenés que hacer vos, en orden** (detalle en `docs/SETUP-CLOUDFLARE.md`)

1. **Activar los emails** (paso 5): que `kalk.com.ar` diga _Active_ en Cloudflare; Email Routing con el alias
   `privacidad@` a tu Gmail; Email Sending para `kalk.com.ar` con sus registros DNS y el DMARC.
2. **Dominios de los Workers** (paso 6): `api.kalk.com.ar` → `kalk-api-production`, `api-test.kalk.com.ar` →
   `kalk-api-test`, `kalk.com.ar` → `kalk-site`.
3. **Verificar a los testers** (paso 5.4): su email en _Destination addresses_; cada uno toca el link una vez. Antes,
   probá si sin verificar ya llega.
4. **Avisarle al orquestador**: pasa Expo Go a `api-test.kalk.com.ar` y hace el registro de punta a punta en producción
   con tu email.
5. **Releer la política** cuando quieras: se cambia en `apps/site/src/pages.ts` y se publica con Actions → Deploy site.

Ya hecho por el orquestador: el deploy a producción (no hace falta que lo corras).

**Actualización (2026-12-11):** los pasos 1 y 2 están hechos: `api.kalk.com.ar`, `api-test.kalk.com.ar` y
`kalk.com.ar` responden, y el código de producción llegó por email desde `codigo@kalk.com.ar`. Expo Go pasa a
`https://api-test.kalk.com.ar`. Registro de punta a punta en producción verificado (código por email → sesión →
`/sync/bootstrap` y `/sync/pull` 200); esa cuenta se borró (`DELETE /account`, después 401): producción queda vacía
para la beta. Un email sin verificar **no** recibe el código en el plan Free: cada tester se verifica en
Email Routing → Destination addresses (o Workers Paid, USD 5 por mes).

**Pasar tus datos de pruebas a producción** (probado con tests: sube todo con los mismos ids)

1. En Expo Go (pruebas): Perfil → **Exportar datos** → guardalo en Archivos o iCloud Drive.
2. En la app de la beta (producción), **antes de crear la cuenta**: Perfil → **Importar datos** → elegí ese archivo.
3. Creá la cuenta: la primera subida manda todo. También anda importando después de entrar, **solo si la cuenta de
   producción está vacía**: importar reemplaza todo lo del teléfono, y en una cuenta con datos borraría lo que había.

**Qué falta para la beta** (otro prompt): las cuentas de Apple Developer y Google Play (las crea el dueño), la app
propia (builds de TestFlight y Google Play, canal `production` de EAS Update con la URL de producción) y «Continuar con
Apple».

Consumo: 2 subagentes `sonnet` (email + test de mudanza de datos; sitio + política, con 1 ronda de correcciones).

## Expo Go conectado al servidor de pruebas (2026-12-10)

Servidor de pruebas: `https://kalk-api-test.kalk-putallaz.workers.dev` (Worker `kalk-api-test`, base D1 `kalk-test`,
modo prueba: el código vuelve en la respuesta para `TEST_EMAILS`). El EAS Update de `preview` lleva esa URL en
`EXPO_PUBLIC_API_URL`, así que en Expo Go las cuentas ya están disponibles. Producción sigue sin desplegar (manual).

**Registrarte desde Expo Go (5 pasos)**

1. Cerrá Kalk en Expo Go del todo y volvé a abrirlo: baja el update nuevo (si no, cerrá y abrí otra vez).
2. Perfil → **Crear cuenta** → **Continuar con email**.
3. Escribí tu email de prueba (el de `TEST_EMAILS`) y tocá **Mandar código**. No llega ningún mail: es el modo prueba.
4. En la pantalla del código aparece el recuadro **Modo prueba** con los 6 dígitos: tocalo y se completa solo.
5. Entrás a la cuenta: la app sube tus entrenos (A4) y el ícono de la nube en Hoy pasa a «Todo subido».

Verificado con `curl` (2026-12-10): `/health` → `{"ok":true,"environment":"test"}`; `POST /auth/code` con el email de
prueba devuelve `testMode` + código (otro email: solo `{"ok":true}`); `POST /auth/verify` da la sesión;
`GET /sync/bootstrap` → 200. Esa cuenta de prueba se borró (`DELETE /account`): tu primer registro arranca limpio.

Consumo: 0 subagentes.

## El pedido de cuenta ya no bloquea sin servidor (`fix/pedido-sin-servidor`, 2026-12-10)

Bug: con señal y sin servidor (el update apuntaba a `localhost`), al 4.º entreno se abría el pedido de cuenta y no se
podía entrenar. Ahora el pedido exige un servidor que respondió (último sync o `GET /health` de 3 s); si no responde, el
entreno arranca y se pide la cuenta cuando responda. Sin `EXPO_PUBLIC_API_URL` en una build publicada no hay cuentas
(ni pedido, ni margen, ni recuadro); Perfil → Cuenta dice «Todavía no está disponible.». Tests: motor (sin servidor,
servidor, sin red, timeout), `useStartWorkout` (con red sin servidor arranca; con servidor pide) y `margin`/`config`
(sin API nunca pide). Mirar en el iPhone: Perfil → Cuenta «Todavía no está disponible.» (estado sin artboard).
Consumo: 0 subagentes (el orquestador, por urgencia).

## V2 · etapa 2: pantallas de cuenta (S11, 2026-12-09)

PRs: #101 (diseño A1–A10 y S11, §4.10 de SCREENS, decisiones del dueño, contratos), #103 (por qué falló el código +
cliente de login), #106 (A1, A2, A3, A9), #107 (margen de 3 entrenos y el motor conectado a la app), #108 (A4, nube en
entrenos viejos, abrir uno viejo) y #109 (A5 ícono de sync, A6 Perfil → Cuenta, cerrar sesión y borrar cuenta). Abajo, el
detalle de cada PR; las comparaciones lado a lado están en `docs/verificacion/cuenta-*/`.

**Qué quedó hecho.** Por primera vez la app habla con el servidor: con 3 entrenos empezados sin cuenta pide crearla (sin
señal nunca bloquea: entrenás igual y la pide al volver la señal), el login es por código de 6 dígitos, el primer login
sube todo con progreso real y junta lo del teléfono con lo de la cuenta, y un teléfono vacío baja lo último (los viejos
con nube). Perfil → Cuenta tiene el estado, cerrar sesión (deja el teléfono vacío, avisa si falta subir algo) y borrar
cuenta (escribiendo BORRAR). Exportar e importar siguen en Perfil detrás de `MOSTRAR_RESPALDO_ARCHIVO = true`. Ingresar
con Apple existe detrás de `appleSignIn = false`. No van en esta etapa: A8 (Live Activity) y Apple. **No hubo deploy.**

**Para probar en Expo Go** (hace falta el servidor local, porque no hay deploy):

1. En la compu: `cp apps/api/.dev.vars.example apps/api/.dev.vars`, después, desde `apps/api/`,
   `npx wrangler d1 migrations apply DB --local` y
   `npx wrangler dev --ip 0.0.0.0 --var EMAIL_MODE:reveal --var TEST_EMAILS:<tu email>`.
2. Arrancá la app con la IP de la compu en la red: `EXPO_PUBLIC_API_URL=http://<ip-de-la-compu>:8787 npx expo start`
   (desde `apps/mobile/`). El teléfono y la compu en el mismo Wi-Fi.
3. Registrate con tu email: A3 muestra el código con la marca «Modo prueba».
4. Mirá subir los entrenos en A4 («N de M entrenos») y el aviso «se juntaron» si la cuenta ya tenía datos.
5. Modo avión a mitad de A4: tiene que pausar y seguir solo al volver la señal.
6. Cerrá la app a mitad de A4 y abrila: vuelve a A4 y sigue donde estaba.
7. Perfil → Cuenta → Cerrar sesión y volvé a entrar: bajan los últimos 4 completos; los viejos aparecen con nube en el
   historial y en Progreso, y se bajan al abrirlos (sin señal se ve el resumen).
8. En otro teléfono o reinstalando: entrená 3 veces sin cuenta; al empezar el cuarto pide la cuenta (con modo avión,
   arranca igual y la pide al volver la señal).

**Para confirmar:** el tiempo de CPU del Worker al recalcular resúmenes se mide recién con el primer deploy. Las listas
«Para mirar en el iPhone / Android» de cada PR, abajo.

Consumo de la etapa 2: 3 subagentes, todos `sonnet` (uno de servidor y dos de front, reusados con `SendMessage`; máximo 2
a la vez); 1 ronda de feedback en #106, #108 y #109 (merge), ninguna en #103 y #107.

## V2 · etapa 2, PR 3: Datos y nube (`feat/cuenta-datos`, 2026-12-09)

A4 `cuenta/datos` aparece al verificar el código: «Pasando tus datos» (`firstUpload`), «Bajando tu cuenta» (`bootstrap`),
pausa sin señal (barra amarilla + aviso) y «Listo» con lo juntado (`snapshot.merged`, luego `acknowledgeMerged()`). Si la app
se cierra a mitad, Hoy vuelve a A4 una vez por apertura (`?reabierta=1`). Mapeo puro en `lib/sync/transfer.ts`. Nube en
Hoy, Historial y Progreso para entrenos solo en la cuenta; al abrir uno viejo el Resumen lo baja
(`lib/sync/useWorkoutDownload.ts`: online baja, sin señal muestra el resumen con aviso) y editarlo no rompe
(`WorkoutOnlyInAccountError` → texto de S11 en `lib/errors.ts`). Vista web: `?upload=88/142`, `?download=3/4`,
`?merged=12/142`, `?cloud=1`. Comparación: `docs/verificacion/cuenta-datos/README.md`.
Subagentes lanzados en esta tarea: 0.

## V2 · etapa 2, PR 2: Margen de 3 entrenos (`feat/cuenta-margen`, 2026-12-09)

El motor de sincronización ya corre en la app: `createAppData` (`src/data/`) abre SQLite, crea el `SyncEngine` (store SQLite
detrás de la misma cola que los repos, `TokenStore`, `expo-network`, `fetch` global + `EXPO_PUBLIC_API_URL`) y
`SyncProvider` (`lib/sync/`) lo arranca, llama `onForeground` al volver a primer plano y expone `useSyncSnapshot()`.
Cada forma de empezar un entreno pasa por `useStartWorkout` (Hoy: día y libre; Elegir día): cuenta con
`onWorkoutStarted`, abre `AccountGate` (`cuenta/pedido`) al cuarto con señal y, sin señal, arranca igual con el aviso de 4 s
y `setPendingAccountGate(true)`. Al próximo abrir con señal, Hoy muestra «Volvió la señal» (`?variant=senal`); «Ahora no» y
«Continuar con email» limpian la marca. La línea de Hoy (`GuestAllowance`) y el recuadro del Resumen (`GuestSavedBox`, solo
al terminar un entreno) salen de `lib/sync/margin.ts`. `cuenta/codigo` llama `engine.login(session)`. Parámetros solo de la
vista web para el snapshot: `?guest=N&offline=1&pending=1&account=1`. Comparación: `docs/verificacion/cuenta-margen/README.md`.

**Para mirar en el iPhone:** «sin señal» real (modo avión) con el cuarto entreno y el aviso de 4 s sobre Entrenando; que
`expo-network` avise al volver la señal y Hoy abra «Volvió la señal»; el login de A3 con el servidor (`engine.login` sube todo
en segundo plano; A4 sigue pendiente, PR 3).

Subagentes en esta tarea: 0 (la hizo el agente de front directamente).

## V2 · etapa 2, PR 1: Cuenta base (`feat/cuenta-base`, 2026-12-09)

A1 Bienvenida, A2 Email, A3 Código (todos los estados) y A9 Privacidad en `apps/mobile/src/app/cuenta/`, con los
componentes de S11 en `components/account/` (`AuthScreen`, `AuthButton`, `EmailField`, `CodeInput`, `ResendTimer`,
`KeyboardDock`) y la lógica en `lib/account/` (URL de la API `EXPO_PUBLIC_API_URL`, cliente, `deviceId`, `TokenStore` en
`expo-secure-store`). Tras verificar: guarda la sesión y `router.replace('/')`. Faltan (PRs siguientes): entradas desde
Hoy/Perfil (2 y 4), A4 migración de datos (3: hay un TODO en `codigo.tsx`), margen de 3 entrenos (`GUEST_ALLOWANCE`
es solo texto), `hasSeenWelcome`. Para llegar a A1 mientras tanto: deep link `kalk:///cuenta/bienvenida` (o la ruta
`/cuenta/bienvenida` en la vista web). Comparación contra el diseño: `docs/verificacion/cuenta-base/README.md`.

**Para mirar en el iPhone / Android** (la vista web no los simula): el teclado de `KeyboardDock` (12 pt arriba del
teclado; en Android confía en `softwareKeyboardLayoutMode: "resize"` con edge-to-edge, a confirmar), «Desde Mail» del
código en iOS, «Pegar» con el portapapeles real de Android, `submitBehavior="submit"` del email (el teclado no se baja
al mandar), el anillo naranja del campo de email al mandar, el fundido del `Keyboard.dismiss()` al verificar, la
apertura del navegador de la app en A9 y el modo prueba (`EMAIL_MODE=reveal`) contra `wrangler dev`.

Subagentes en esta tarea: 0 (la hizo el agente de front directamente).

## V2 · etapa 2, PR 4: Perfil y Cuenta (`feat/cuenta-perfil`, 2026-12-09)

A5 (ícono de sync en Hoy + hoja) y A6 (`cuenta/index`, `cuenta/borrar`, «Cuenta borrada») sobre el motor ya conectado.
Perfil: fila «Cuenta» / «Crear cuenta»; export e import quedan detrás de `MOSTRAR_RESPALDO_ARCHIVO`. Lógica en
`lib/account/accountFlows.ts` (cerrar sesión y borrar, con tests de motor falso) y `syncStatus.ts`. Comparación:
`docs/verificacion/cuenta-perfil/README.md`. No tocados (otro agente, PR3): A4 migración, nube en entrenos viejos.

**Para mirar en el iPhone / Android:** la alerta nativa de cerrar sesión (`Alert.alert`), el ícono de Hoy con un entreno
en curso (no se dibuja), la hoja de sync sobre la barra de pestañas y el scroll de «Borrar tu cuenta» con el teclado real.

Subagentes: 0 (la hizo el agente de front directamente).

## Teléfono vacío: baja solo lo último (2026-12-09)

PRs: #98 (contratos y plan §9), #99 (parches de Expo 58.1), #100 (resumen liviano por entreno en `@gym/core`), #102
(servidor: `GET /sync/bootstrap`, `GET /sync/workouts/:id`, resúmenes guardados en D1), #103 (por qué falló el código +
cliente de login) y #104 (teléfono: SQLite v9, bootstrap, bajar un entreno viejo, cerrar sesión vacía el teléfono).

**Qué quedó hecho.** Un teléfono vacío baja todo lo que no es historial, los 4 últimos entrenos completos y un resumen de
cada entreno viejo (fecha, nombre, duración, mejor serie por ejercicio). Progreso, récords y «Anterior» funcionan sin
señal con esos resúmenes. Un entreno viejo se baja entero al abrirlo con señal; sin señal se ve el resumen. Uno «solo en
la cuenta» no se edita hasta bajarlo. La bajada y la primera subida se retoman tras cortes o al cerrar la app. Cerrar
sesión avisa si hay cambios sin subir y, confirmado, deja el teléfono vacío (reemplaza el punto 5 de la etapa 1).
Exportar no cambió (formato v8, sin los entrenos solo en la cuenta). **La app todavía no cambió para el usuario**: el
motor se conecta con las pantallas de cuenta (etapa 2).

**Para confirmar:** el tiempo de CPU del Worker al recalcular resúmenes (tope de 25 por pedido, plan gratis de 10 ms) se
mide recién con el primer deploy.

**Pendiente:** subir `digests` al contrato `Repositories` (hoy `RepositoriesWithDigests` en core).

Consumo: 2 subagentes (`sonnet`): servidor y teléfono, reusados con `SendMessage`; 1 ronda de feedback cada uno.

## V2 · etapa 1: servidor, login por código y sincronización (2026-12-06)

Plan técnico: `docs/V2-PLAN.md`. PRs: #89 (plan), #90 (contratos), #91 (Worker base: Hono + D1 + tests en workerd),
#92 (guía de Cloudflare y workflow de deploy, apagado), #93 (datos locales v8: semanas, `authorId`, cola de cambios con
triggers, HLC, UUID v7), #94 (login con código de 6 dígitos, refresh y borrar cuenta), #95 (sync en el servidor:
push/pull, gana la última edición por fila) y #96 (motor: `SyncEngine` en `@gym/core`, probado contra el Worker real).

**Qué quedó hecho.** El servidor completo corre local y en CI: pide y verifica el código, mantiene la sesión
(1 h + refresh de 180 días), borra la cuenta, y sube y baja cambios. En el teléfono, cada cambio queda anotado en una
cola dentro de SQLite y el motor la sube cuando hay señal, en tandas de 500, retomando si se corta o se cierra la app.
El primer login sube todo. Con 3 entrenos sin cuenta se pide registrarse, nunca sin señal. **La app no cambió para el
usuario**: el motor existe pero todavía no está conectado (no hay pantallas de cuenta). No hubo deploy.

**Para confirmar** (están construidas así; cambiarlas es posible):

1. **Herramientas del servidor:** Hono, login propio (en vez de una librería como Better Auth) y SQL escrito a mano sin
   ORM. Menos piezas, todo gratis dentro de Cloudflare.
2. **Conflictos:** si el mismo dato se edita en dos teléfonos sin señal, queda la edición más nueva de esa fila (por
   ejemplo, la serie entera), no una mezcla. Un teléfono con la hora muy adelantada no puede ganar siempre.
3. **Contador sin cuenta:** arranca con los entrenos que ya hay en el teléfono. Si ya tenés más de 3, se te pide la
   cuenta apenas haya señal (podés seguir entrenando igual).
4. **Modo de prueba:** el código de login se muestra en la respuesta solo en el entorno de pruebas y en desarrollo, y
   solo para los emails de `TEST_EMAILS`. En producción es imposible (hay test).
5. **Cerrar sesión con cambios sin subir:** avisa cuántos faltan y no cierra salvo que se confirme. Los datos del
   teléfono nunca se borran al cerrar sesión.
6. **Borrar cuenta:** borra todo en el servidor al instante. Repetir el pedido con la sesión vieja da "no autorizado"
   (la sesión murió con la cuenta).

**Lo que tenés que hacer vos:** seguir [`docs/SETUP-CLOUDFLARE.md`](SETUP-CLOUDFLARE.md): cuenta gratis de Cloudflare,
las dos bases (`kalk-test`, `kalk-prod`), un token con permisos mínimos y tres secretos en GitHub. Con eso, cada merge
a `main` despliega solo al entorno de pruebas (el workflow `Deploy API` hoy se saltea, en verde, porque faltan).
Dominio y email se pueden dejar para después: el entorno de pruebas anda sin ellos.

**Etapa 2:** pantallas de cuenta (S11: email, código, estado del respaldo, pedido de registro, borrar cuenta), conectar
el motor a la app (`expo-secure-store`, `expo-network`, sincronizar al volver a la app y al terminar un entreno),
primer deploy a pruebas y beta con los amigos y el profe (iPhone y Android), dominio y envío de emails, política de
privacidad. Después: login con Apple y Live Activity. Pendiente aparte: PR de dependencias (ESLint 10); TypeScript 7
espera a `typescript-eslint`.

Subagentes: 2 lanzados en esta tarea, los dos con `model: "sonnet"`: API (reusado para login y sync) y datos locales
(reusado para el motor). Ninguno con Opus. El plan, los contratos, la guía de Cloudflare, el workflow de deploy, el
candado del modo de prueba, las revisiones y los merges los hizo el orquestador.

## Notas por ejercicio: la fija y la de hoy (2026-12-06)

Aprobado N-1a · N-2a · N-3a · N-4a · N-5a (`design/S10`, `N1`–`N4`). PRs: #84 (datos v7: `WorkoutExercise.note`,
`setNotes` también en el catálogo, migración v7 que pasa las notas de Armar día a la nota fija, export v7), #85 (nota fija
con `PinnedNote` y la hoja `NoteComposer`), #86 (Resumen, detalle del entreno y Progreso) y #87 (nota de hoy en
Entrenando: botón al lado de "+ Serie", "La última vez", card colapsada y panel de superserie). Comparaciones:
`docs/verificacion/nota-fija/`, `docs/verificacion/nota-de-hoy/` y `docs/verificacion/notas-resultados/`.

**Para probar en el iPhone:**

1. **Mariposa → tocá la línea con el pin → escribí "asiento 4" (o tocá "Asiento") → Listo.** En el próximo entreno con
   Mariposa, la nota aparece arriba de las series.
2. **"Nota de hoy" → "Pesada" → Listo.** Se ve en el Resumen debajo de Mariposa y, en el próximo entreno, como "LA
   ÚLTIMA VEZ".
3. **Armar día:** la nota que tenías en un ejercicio planificado ahora está en su nota fija (y en Crear/Editar ejercicio
   dice "Nota fija").
4. **La hoja con el teclado real**, en el último ejercicio y en el panel de una superserie: no queda tapada; mientras
   escribís, la barra de descanso se oculta y el tiempo sigue en el encabezado de la hoja (si termina, vibra).
5. **Deslizar la hoja hacia abajo o tocar afuera** guarda la nota.

Subagentes: 3 lanzados en esta tarea, todos con `model: "sonnet"`: datos (uno nuevo); nota fija y nota de hoy (el de
teclado, reusado dos veces); resultados (el de unidades, reusado). Ninguno con Opus. Los contratos v7, la copia del
diseño, las revisiones y los merges los hizo el orquestador.

## Entrenando: teclado en el último ejercicio, series con unidad y rangos de reps (2026-12-05)

Del iPhone del dueño (rutina "Empuje"). PRs: #80 (toda serie escrita lleva la unidad: "10 kg × 11", un solo
formateador `lib/formatSet.ts` y un test que falla si queda un "10 × 11" suelto), #81 (el campo en foco queda arriba de
la barra "Listo / Siguiente" en cualquier ejercicio, una sola estrategia de teclado) y #82 (los rangos "10-15" y "AMRAP"
a 16 pt dentro del campo REPS). Comparaciones: `docs/verificacion/series-con-unidad/`,
`docs/verificacion/teclado-ultimo-ejercicio/` y `docs/verificacion/rango-reps/`.

**Para mirar en el iPhone:**

1. **Último ejercicio (4 de 4) → tocá KG de la última serie:** el campo queda arriba de "Listo / Siguiente"; también con
   la barra de descanso visible y en un entreno libre con un solo ejercicio.
2. **"Siguiente" desde la última serie de un ejercicio:** pasa al KG de la primera serie del siguiente y se ve.
3. **ANTERIOR y "mejor":** se leen "10 kg × 11" (o lb si está elegido en Perfil); los kg con decimales, con coma
   ("82,5").
4. **Superserie de 3 y de 4 vueltas:** las celdas "80kg×8" entran sin achicar el número; con 4 o más vueltas la planilla
   se desliza de costado.
5. **Mariposa (3 × 10-15):** el "10-15" entra en el campo REPS, igual que "AMRAP".

Diferencia conocida: P03, P03b, P04 y P09 son prototipos que solo se dibujan con el runtime del diseño, así que
`tools/design-compare` los ve vacíos; se compararon contra su HTML y contra SS2.

Subagentes: 2 lanzados, los dos con `model: "sonnet"` (unidades, con una ronda; teclado, con una ronda y reusado para los
rangos). Ninguno con Opus. Los merges y las revisiones los hizo el orquestador.

## Accesorios por serie y pista de deslizar (2026-12-02)

Aprobado AC-1a · AC-2a · AC-3c · AC-4b · AC-5a (`design/S9`, `AC1`–`AC5`). PRs: #73 (diseño y contratos de Settings),
#74 (pistas de deslizar), #75 (datos v6: migración, export v6, récords por combinación), #76 (Perfil), #77 (Expo 58.1.1,
`main` estaba en rojo por expo-doctor), #78 (Resumen, series y filtro de Progreso) y #79 (Entrenando: chips, arrastre, hoja
del ⋯, smoke del caso del dueño).

Comparaciones: `docs/verificacion/pistas-deslizar/`, `docs/verificacion/accesorios-perfil/`,
`docs/verificacion/accesorios-resultados/` y `docs/verificacion/accesorios-entrenar/`. Smoke (activar en Perfil,
straps y muñequeras, jalón con straps en las series 1 y 2 y sin en la 3, Resumen, filtro de Progreso, apagar sin dejar
rastro): pasa en jest (`accessoriesSmoke.test.tsx`) y en la vista web (`docs/verificacion/accesorios-smoke/`).

**Para mirar en el iPhone:**

1. **Entrenando, primera vez:** 1,2 s después de entrar, la primera serie pendiente asoma y muestra el rojo de "Quitar";
   con Reduce Motion, solo el texto. La pista se va con el primer deslizamiento real o la ✕ (también la de Hoy).
2. **Perfil → Accesorios por serie:** la hoja "Crear accesorio" con su grabber y el borde naranja del campo.
3. **Resumen de un entreno con accesorios:** la marca "STRAPS" bajo la mejor serie y la sección "SERIES".
4. **Progreso de un ejercicio con series con y sin straps:** el segmentado "Todas · Con straps · Sin straps".
5. **Entrenando con accesorios:** el tamaño de los chips (34 pt, área de toque de 44), la animación al tocarlos y la
   háptica; que no se confundan con el ✓ de la serie ni con "Te toca".
6. **⋯ del ejercicio → "Accesorios":** que la hoja abra bien después de cerrarse el menú (dos modales seguidos en iOS).

Pendiente chico: en la web el chip no expone `aria-checked` (react-native-web no pasa el `accessibilityState` del rol
switch); en iOS el estado sí llega a VoiceOver.

Subagentes: 3 lanzados, los tres con `model: "sonnet"` (pistas, reusado para Entrenando y el smoke; datos; Perfil,
reusado para resultados). Ninguno con Opus. Los contratos, la copia del diseño, Expo 58.1.1 (#77) y los merges los hizo
el orquestador. Un corte por el límite de 5 horas: los agentes se retomaron con `SendMessage`.

## Verificación contra el diseño y GroupTable a todo el ancho (2026-12-01)

Regla nueva en `CLAUDE.md` → "Verificación contra el diseño": toda pantalla cambiada se compara lado a lado con su
artboard (`tools/design-compare/`) antes de mergear, y la vista web simula los insets de un iPhone (59 arriba, 34 abajo).
Cuatro ramas, en este orden: `chore/regla-diseno` (regla, herramienta, insets) → `fix/teclado-next` →
`fix/verificacion-pantallas` → `fix/grouptable-ancho`.

- **GroupTable:** la planilla usa todo el ancho de la card; columna de nombres fija de 96 pt con el nombre completo a 2
  líneas; vueltas con `flex: 1` y mínimo de 52 pt; scroll horizontal con 6+ vueltas, con la vuelta en curso a la vista;
  celdas por tiempo en "0:45"; "KG"/"REPS" dentro de cada caja del panel de carga.
- **Teclado numérico:** sin el "Next" flotante de iOS encima de nuestra barra (los kg tenían `returnKeyType`); el
  build propio declara español como idioma de la app.
- **Pantallas tocadas hace poco:** Armar día con grupo, GroupSheet, GroupDoneRow, QuickAddSheet, TimeSetRow y Rutinas
  (no más "Se borran sus 0 días").

Comparaciones (imagen y lista de diferencias, error o justificada):

- `docs/verificacion/regla-diseno/`: Hoy vacío contra P02.
- `docs/verificacion/grouptable-ancho/`: superserie de 2, 3 y 6 vueltas, grupo de 6 ejercicios, nombre largo, palabra
  larga, miembro por tiempo, grupo hecho.
- `docs/verificacion/pantallas/`: superseries, En el gym y los cambios de la auditoría.

**Para mirar en el iPhone** (no se ve en la vista web):

1. **Hojas nativas** (GroupSheet, QuickAddSheet, Editar ejercicio): grabber, esquina de arriba, encabezado con aire;
   "Varios" y "Listo" a la derecha.
2. **QuickAddSheet con el teclado:** borde naranja al buscar, "Crear y agregar" arriba del teclado y la tarjeta
   "NUEVO · …" con scroll.
3. **Entrenando con el teclado:** barra "Siguiente / Listo"; el toast "Deshacer" no tapa "Finalizar" ni el ⋯.
4. **Burbuja de vidrio de iOS 26** en "Agrupar" / "Guardado" de Armar día y en la flecha.
5. **⋯ del grupo:** el menú se abre anclado bajo el botón (Agregar al grupo / Desagrupar).
6. **Háptica** al tildar y al agregar un reciente; barra de progreso de la serie por tiempo.
7. **Superserie de 3 vueltas** a todo el ancho y **una de 6**: scroll con la columna de nombres quieta y la vuelta en
   curso a la vista; "DESCANSO · ENTRE VUELTAS" en un renglón.
8. **Entrenando → tocá KG:** arriba del teclado solo está "Listo / Siguiente", sin el botón flotante "Next".

En la web las hojas se ven a pantalla completa: es normal, en el iPhone son hojas.

Subagentes: 2 lanzados, los dos con `model: "sonnet"` (GroupTable, reusado una vez con `SendMessage` para la ronda de
correcciones; pantallas, sin ronda). Ninguno con Opus. La regla, la herramienta, los insets, el teclado y el arreglo de "0 días"
los hizo el orquestador.

## Auditoría de UI: padding, safe areas y headers (2026-11-30)

Detalle en `docs/AUDITORIA-UI.md` (4 altas, 13 medias, 18 bajas; las bajas dudosas quedan anotadas sin tocar). PRs
#65 (los 4 problemas marcados en el iPhone), #66 (vuelve la barra del teclado del tiempo, que se había perdido en #60),
#67 (rutinas, selectores y diálogos) y #68 (Entrenando, hojas y toast). El smoke web no ve notch, barra de estado ni
hojas nativas: esto se revisa en el iPhone.

**Para mirar en el iPhone:**

1. **Armar día y Armar rutina:** arriba a la derecha no hay ningún botón vacío (solo "Agrupar" si hay 2 o más
   ejercicios sueltos, y "✓ Guardado" después de un cambio).
2. **Progreso → elegir ejercicio:** se abre como hoja; el título "ELEGÍ UN EJERCICIO" y la X quedan debajo de la hora
   y la batería, no encima.
3. **Hojas (Editar ejercicio, Agregar ejercicio, Descanso, Grupo, Agrupar con, Reordenar):** arriba se ve el grabber y
   el título tiene aire, no pegado al borde.
4. **Agregar ejercicio → escribí un nombre nuevo → "Crear «…»":** "Crear y agregar" queda arriba del teclado.
5. **Entrenando → quitá una serie o agregá un ejercicio:** el toast "Deshacer" aparece debajo del header, sin tapar
   "Finalizar" ni el ⋯.
6. **Entrenando → tocá KG o REPS:** arriba del teclado aparece "Siguiente / Listo"; "Siguiente" pasa de kg a reps y a
   la serie siguiente. Lo mismo en el TIEMPO de una plancha.
7. **Armar día → "Agrupar":** la barra "Cancelar / Agrupar (n)" queda arriba de la rayita de abajo (home indicator).
8. **Hoy vacío** (sin rutinas ni entrenos): se puede scrollear hasta el último botón.
9. **Un ⋯ de una fila de abajo** (Rutinas, Elegir ejercicio): el menú se abre entero dentro de la pantalla.
10. **Borrar un entreno con récord** (diálogo largo): los botones "Cancelar / Eliminar" siempre se ven.
11. **Elegir ejercicio / Crear ejercicio con el teclado abierto:** "Agregar (n)" y "Guardar" suben arriba del teclado.

Subagentes: 2 lanzados, los dos con `model: "sonnet"` (cada uno auditó su lote y después arregló sus filas, reusados
con `SendMessage`; el tercer lote lo auditó el primero). Ninguno con Opus. Los 4 problemas del iPhone (#65) y la
restauración (#66) los hizo el orquestador.

## Superseries y circuitos (2026-11-29)

Aprobado "SS-1a · SS-2a · SS-3c · SS-4a · SS-5a", tope 6 por grupo (`design/S8`, `SS1`–`SS4`). PRs #61 (datos v5:
grupos, `executionOrder`, migración y export v5), #62 (agrupar en Armar día), #63 (planilla en Entrenando, descansos
corto/largo con "Sigue: …", notificación con la vuelta) y #64 (agrupar en el gym y Resumen).

Verificado en la web (sin warnings en la consola): el caso del dueño (Press banca + Sentadilla búlgara, 1:00 / 3:00,
3 vueltas: A1 → 1:00 "Sigue: A2", A2 → 3:00 "Sigue: A1"…, y al final "SUPERSERIE A · 3 VUELTAS" y sigue el Remo);
un circuito de 4 con la Plancha de 2 series (en la vuelta 3 se saltea y el descanso largo pasa al Remo); agrupar en
pleno entreno de rutina y guardarlo con "Actualizar Día 1"; agrupar en un entreno libre; los ejercicios sin grupo se
ven igual que antes.

**Para probar en el iPhone (tu caso real en el gym):**

1. En Armar día: "Agrupar", tildá banco plano y búlgaras, "Agrupar (2)". Tocá el chip "1:00 · 3:00" y dejalo así.
2. Empezá el día y hacé las 3 vueltas: después del banco tiene que arrancar "ENTRE EJERCICIOS 1:00" con "Sigue: A2 ·
   Sentadilla búlgara"; después de las búlgaras, "ENTRE VUELTAS 3:00".
3. Con el aviso de descanso prendido, bloqueá el teléfono en un descanso: llega "A la barra: Sentadilla búlgara ·
   vuelta 2 de 3".
4. Que el panel de carga (KG, REPS, ✓) se vea entero arriba del temporizador después de cada serie, sin scrollear.
5. Probá "Agrupar con…" desde el ⋯ de un ejercicio en un entreno sin grupos y, al finalizar, "Actualizar <día>".

Subagentes: 3 lanzados, todos con `model: "sonnet"` (back; front de Armar día; front de Entrenando, reusado con
`SendMessage` para el PR de en el gym y una ronda de revisión). Ninguno con Opus.

## En el gym: agregar rápido y ejercicios por tiempo (2026-11-29)

Aprobado "G1: 1b · 2a · 3a · 4a · G2: 1c · 2A · 3a · 4 ±5 s" (`design/S7`, `G1`, `G2`, `G3`). PRs #57 (datos v4:
tipos de registro, duraciones, récords de tiempo, export v4), #58 (agregar en el gym), #59 (tiempo al crear y
planificar) y #60 (cronómetro, Resumen y Progreso por tiempo). Superseries: fuera de esta tanda (solo el lugar, S7 §7).

Verificado en la web (sin warnings en la consola): entreno libre con la hoja abierta sola, un reciente en un toque,
búsqueda y "Crear «…»" sin salir; Plancha 3 × 0:45 con el cronómetro (OBJETIVO CUMPLIDO, "Listo" arranca el descanso,
arrancar otra serie lo cierra) y una serie escrita a mano (52 → 0:52); "En series por tiempo" y el récord de tiempo en
el Resumen; "MEJOR TIEMPO … ANTES … PR" en Progreso; los ejercicios de reps se ven igual que antes.

**Para probar en el iPhone:**

1. **Teclado:** en un entreno libre, la hoja "Agregar ejercicio" abre con el teclado; tienen que verse 3 o 4
   recientes y, al escribir un nombre nuevo, "Crear y agregar" arriba del teclado, sin taparse.
2. **Cronómetro bloqueado:** Plancha → ▶ → bloqueá el teléfono antes de llegar al objetivo. Con el aviso de descanso
   prendido llega "Objetivo cumplido · Plancha 0:45". Al desbloquear, el cronómetro marca el tiempo real (no se
   atrasó).
3. **Vibración:** con la app abierta, al llegar al objetivo vibra y la barra pasa a verde.
4. **Corregir a mano:** tocá el tiempo de una serie hecha, escribí 52 y tocá "Listo" en la barra del teclado: queda
   0:52.
5. **Datos viejos:** tus entrenos de antes y sus récords se ven igual.

Subagentes: 3 lanzados, todos con `model: "sonnet"` (back; front de agregar, reusado con `SendMessage` para planificar;
front entrenar). Ninguno con Opus.

## Regla de consumo vigente (2026-11-28)

`CLAUDE.md` → "Requisitos permanentes" → "Consumo": subagentes siempre con `model` explícito (`sonnet` por
defecto, `haiku` para lo mecánico, nunca `opus`/`fable`), máximo 2 a la vez, reusar con `SendMessage`, prompts
cortos, máximo 2 rondas de feedback por PR y una línea de consumo al final de cada tarea.

Subagentes: 0 (tarea hecha por el orquestador).

## Arreglos: ✓ que borraba una serie, kg vacíos, aviso de descanso y card final (2026-11-25)

Rama `fix/set-swipe`. Qué pasaba y qué cambió está en `docs/DECISIONS.md` (las líneas del 2026-11-25 que
empiezan con "Bug", "Kg vacíos", "Aviso de descanso" y "Card final").

**Para probar en el iPhone:**

1. **✓ varias veces seguidas:** entreno libre → Aperturas con mancuernas (3 series). Tocá ✓ sin poner kg:
   la serie no se completa, el campo de kg tiembla y queda listo para escribir. Escribí los kg y tocá ✓ en
   las tres, rápido. Tienen que quedar las 3, en verde (no rosa ni rojo) y sin ningún "Quitar" asomando.
2. **Scrollear no borra:** con un ejercicio abierto, scrolleá la lista en diagonal, a propósito. Ninguna
   fila se tiene que correr.
3. **Quitar con "Deshacer":** deslizá una serie a la izquierda. Un poco: aparece "Quitar" en rojo (tocar la
   fila la cierra). Hasta más de la mitad de la pantalla: se quita y abajo aparece "Serie quitada ·
   Deshacer". Tocá "Deshacer" y vuelve.
4. **Card nueva:** al completar todo aparece "SESIÓN COMPLETA" con "1 ejercicio · 3 series · 360 kg" (o lo
   que hayas hecho), sin "Buen laburo".
5. **Vibración al terminar el descanso:** con la app abierta, esperá a que el temporizador llegue a cero: el
   teléfono vibra y la barra dice "A LA BARRA". Con la app abierta no aparece banner (así está diseñado).

**Si el aviso de descanso no llega: el diagnóstico.** En Perfil, abajo de todo, mantené apretada la versión
de "Acerca de Kalk" durante 1,5 s. Debajo del switch "Aviso de fin de descanso" aparece "Diagnóstico del
aviso". Tocá "Probar aviso en 5 s" y **bloqueá el teléfono enseguida**. Según lo que veas:

| Lo que muestra                                                                               | Qué significa                                              | Qué hacer                                                                                                       |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| "Permiso: denied" o "iOS status: 1 (negado)"                                                 | iOS no deja notificar a Expo Go                            | Ajustes de iOS → Expo Go → Notificaciones → permitir                                                            |
| "iOS allowsAlert: false" o "iOS pantalla bloqueada: false"                                   | Hay permiso pero sin banners o sin pantalla bloqueada      | Ajustes de iOS → Expo Go → Notificaciones → prender "Pantalla bloqueada" y "Banners"                            |
| "Guardado en la app: off" o "unasked"                                                        | La app no programa nada                                    | Prendé el switch "Aviso de fin de descanso"                                                                     |
| "Temporizador de descanso: apagado"                                                          | Sin temporizador no hay descanso que avisar                | Prendé "Temporizador de descanso"                                                                               |
| "Programado…" y la prueba **llega** con el teléfono bloqueado, pero el aviso del descanso no | Falla la programación del descanso                         | Durante un descanso abrí el diagnóstico: "Programadas ahora" tendría que ser 1; si es 0, mandame "Último error" |
| "Programado…" pero la prueba **no llega** con todo permitido                                 | iOS no la entrega (Modo Concentración, Resumen programado) | Revisá Concentración / No molestar y el Resumen programado de iOS                                               |
| "Último error: …"                                                                            | Algo falló al leer, programar o cancelar                   | Mandame ese texto                                                                                               |

En Expo Go el aviso dice "Expo Go", no Kalk.

## Flexibilidad en el entrenamiento y aviso de descanso (2026-11-25)

Decisiones aprobadas: 1b · 2b · 3B · 4 después del actual · 5 primer descanso (`design/S6`, `F1`, `F1b`). PRs
#48 (diseño y contratos v3), #49 (migración, PRs derivados, export v3), #50 (borrar), #52 (libre), #53
(editar en el momento y «Actualizar <día>») y #54 (aviso de descanso).

**Qué hay de nuevo en la app:**

- **Entreno libre:** en Hoy, debajo de la tarjeta del día. Se suman ejercicios sobre la marcha y el nombre se
  arma solo («Libre · Piernas»); se puede cambiar en el Resumen.
- **Cambiar el entreno en el momento:** «+ Serie», deslizar una serie para quitarla, el ⋯ de cada ejercicio (o
  mantenerlo apretado) para agregar serie, moverlo, reemplazarlo, saltarlo o quitarlo, y «Agregar ejercicio»,
  que entra después del actual. Todo lo que se quita tiene «Deshacer» durante 5 s.
- **Resumen:** si cambiaste el plan del día, la tarjeta «Cambiaste el plan de <día>» ofrece «Actualizar
  <día>». La rutina solo cambia si la tocás.
- **Borrar un entreno del historial:** deslizando la fila en Hoy o con «Eliminar entrenamiento» en el Resumen.
  El diálogo dice qué récord vuelve al anterior y hay «Deshacer». Un entreno en curso se descarta desde su ⋯.
- **Aviso de fin de descanso:** notificación local, sin servidor.

Verificado en la vista web (sin warnings en la consola): entreno con rutina (+ Serie, quitar un ejercicio,
finalizar, «Actualizar Día 1»), entreno libre con dos ejercicios, borrar el entreno con PR (el récord vuelve
al anterior en Progreso, y «Deshacer» lo trae de vuelta) y descartar un entreno en curso.

**Para probar en el iPhone (el aviso no se puede probar en la web):**

1. Empezá un entreno y completá una serie: arriba del temporizador aparece «¿Te avisamos al terminar?».
   Tocá «Activar aviso» y aceptá el permiso de iOS.
2. Completá otra serie, bloqueá el teléfono y esperá a que termine el descanso: tiene que llegar «Descanso
   terminado» con «A la barra: serie N de M · <ejercicio>». En Expo Go el aviso aparece como «Expo Go», no
   como Kalk (en un build propio diría Kalk).
3. Completá otra serie y cerrá el temporizador con ✕ (o completá otra serie antes de que termine): bloqueá el
   teléfono y comprobá que no llega ningún aviso del descanso descartado.
4. Con la app abierta, al terminar el descanso no aparece banner ni suena: ya están la vibración y «A LA
   BARRA».
5. En Perfil, apagá «Aviso de fin de descanso» y repetí el paso 2: no llega nada. Si en algún momento negaste
   el permiso, Perfil muestra «Abrir Ajustes».
6. Si en la tarjeta tocás «Ahora no», no se vuelve a preguntar en Entrenando (se prende desde Perfil).

Fuera de esta tanda: la Live Activity (el temporizador en la pantalla bloqueada) queda para V2.

## Hoy rediseñada: KALK arriba y titular (2026-11-19)

Opción 1 de `design/L5` (reemplaza a la B). **En Expo Go:** arriba de Hoy, "KΛLK" centrado en hueso; debajo un
titular que cambia: "HOY TOCA" + el día (con cuándo fue el último entreno y el PR de las últimas dos semanas, si
hay), "QUEDÓ A MEDIAS" si dejaste un entreno sin terminar (ahí el único botón naranja es "Continuar"), o
"PRIMER PASO" con la app vacía. A la derecha, "SEMANA x/N": entrenos de esta semana sobre los días de tu rutina.

## Navegación: solo la flecha (2026-11-19)

Opción A de `design/L5`. **En Expo Go, en el iPhone:**

- En Armar rutina, Armar día, Elegir ejercicio, Crear/Editar ejercicio, Elegir día y Resumen, arriba a la
  izquierda hay solo un chevron blanco hueso: sin "Rutinas", sin el nombre de la rutina y sin naranja.
- Mantené apretado el chevron: el menú muestra los nombres de las pantallas ("Rutina", "Día"…), nunca "HELLO
  WORLD".
- Deslizar desde el borde izquierdo sigue volviendo atrás.
- Elegir ejercicio y Crear ejercicio ahora entran deslizando de costado (antes eran hojas que subían).
- En Armar rutina y Armar día, "✓ Guardado" aparece arriba a la derecha.
- En la hoja de editar ejercicio, "Listo" es blanco hueso.
- El fondo de vidrio de los botones de iOS 26 solo aparece en un build hecho con el SDK de iOS 26.

## La K de Kalk en Hoy (2026-11-19)

Opción **B** de `design/L4` (la que eligió el dueño; reemplaza a la firma al pie de #43). **En Expo Go, sin
build:** en Hoy, con datos y vacía, a la izquierda de la fecha tiene que verse la K blanca hueso (sin naranja ni
baldosa), un filete gris fino y la fecha; abajo, el saludo grande como siempre (sin medidor semanal: queda
fuera de V1). Al final de Hoy ya no hay
firma. «Acerca de Kalk» y la carga no cambian.

## Marca Kalk (2026-11-18)

La app se llama **Kalk**. Logo B3 (K maciza) aprobado; integración según `design/S5` (PRs #40, #41 y #42).

**Qué cambió**

- **Nombre y config** (`app.json`): `name: "Kalk"`, `scheme: "kalk"`, ícono de iOS en tres apariencias (claro,
  oscuro, tintado), ícono adaptivo de Android, favicon y splash con la K (`imageWidth: 120`) sobre `#0B0B0C`
  (antes había un negro verdoso `#0B0F0D`). No cambian el `slug`, el bundle ID, el proyecto de EAS, los updates
  ni la base `gym-app.db`: tus datos siguen ahí.
- **Assets** en `apps/mobile/assets/brand/`; los viejos de `assets/images/` se borraron.
- **Componentes** `KalkWordmark` y `KalkMark` (SVG, nunca tipografía) y colores `brand.*` en el tema.
- **Hoy:** wordmark chico arriba, en hueso (también vacío). Frase nueva: "…y **Kalk** te sugiere qué entrenar
  cada día."
- **Perfil:** bloque "Acerca de Kalk" (ícono a color, wordmark, frase y versión) y "Se exporta
  kalk-backup-AAAA-MM-DD.json".
- **Carga:** réplica del splash dibujada en la app; si tarda más de 1,5 s, "Preparando tus datos…"; al terminar
  la K se achica y se va, y Hoy entra con un fundido.
- **Exportar** genera `kalk-backup-AAAA-MM-DD.json`. Los `gym-app-backup-….json` viejos se siguen importando.
- La marca **no** aparece en Entrenando, Resumen, la tab bar ni los headers de las otras pantallas.

**Lo que ya podés probar en Expo Go** (update de `preview`)

1. Hoy: el wordmark KΛLK arriba a la izquierda, chico y blanco hueso (sin naranja).
2. Perfil, abajo de todo: "Acerca de Kalk" con el ícono a color y la versión.
3. Al abrir la app: la K centrada y la transición a Hoy (la K se achica y se va, Hoy aparece subiendo un poco).
   Si cargar tarda, aparece "Preparando tus datos…".
4. Exportá desde Perfil: en la hoja de compartir el archivo se llama `kalk-backup-…json`. Importar un backup
   viejo (`gym-app-backup-…`) tiene que funcionar igual.

**Lo que necesita un build de preview** (Expo Go muestra su propio ícono y su splash)

- El ícono en la pantalla de inicio en claro, oscuro y tintado (mantené apretado el fondo → Editar → Personalizar).
- El splash nativo: que no haya salto de color ni de posición al pasar a la réplica.
- El nombre **Kalk** debajo del ícono.

Con la cuenta de Apple Developer, desde `apps/mobile` en la PC:

```powershell
npx eas-cli@latest device:create      # solo la primera vez: registra tu iPhone
npm run build:ios:preview             # = eas build --platform ios --profile preview
```

Detalle en `docs/INSTALAR-EN-IPHONE.md` → "Build de preview". Los agentes nunca corren `eas build`.

## Para probar en el iPhone (2026-11-17)

Arreglos de tres bugs que solo aparecían en iOS (PRs #38 y #39). Abrí el update más nuevo de `preview` en Expo
Go y probá:

1. **Nombre (bug "HELLO WORLd").** Renombrá una rutina y un día a "Hello world" con "Listo". El encabezado lo
   muestra en mayúsculas, pero al volver a tocarlo para editar tiene que decir "Hello world" tal cual.
   Mientras escribís se ve el texto real (minúsculas incluidas): es a propósito. Lo que ya quedó mal
   guardado, renombralo a mano.
2. **Hoja "Editar ejercicio".** Tocá un ejercicio del día. Arriba tienen que verse el nombre, "Listo" y el
   control de **Series** (− 3 +), sin franja vacía. Probá − y + (mantené apretado). En "Igual en todas", tocá
   el "3 ×" naranja: lleva al control de series. En "Por serie", usá "Agregar serie" y "Quitar serie" debajo
   de la lista. La hoja ahora ocupa toda la altura y se cierra deslizando hacia abajo o con "Listo".
3. **Descanso.** Desde la hoja, tocá Descanso: también abre como hoja completa; presets, ±15 s y "Sin
   descanso".
4. **Barra del teclado.** Tocá el número grande de reps (o una serie en "Por serie"): arriba del teclado
   numérico tiene que aparecer la barra **AMRAP · – · Siguiente**. Escribí "8", "–", "10" y tocá
   "Siguiente": pasa a la serie siguiente y la fila queda a la vista, no tapada por la barra. "AMRAP" carga
   AMRAP y cierra el teclado. En el campo de Notas la barra **no** aparece.

Si algo de esto falla, mandá una captura: el navegador no puede reproducir la hoja ni el teclado de iOS.

## Ajustes UX (2026-11-17)

Diseño aprobado en `design/` (P06b, P06c, P07b, P07c, P07c2, P07d, P08b, P08c, P03b, S4). PRs #29 (diseño + spec), #31
(parches de Expo), #32 (UF1), #30 (contratos v2, con UB1 #33 y UF2 #34 adentro), #35 (UF4) y #36 (UF3).

**Qué cambió en cada pantalla**

- **Día de rutina:** el nombre del día es un campo editable (se toca y se escribe; "Listo", tocar afuera o volver
  guarda). La lista de ejercicios queda cerrada: cada fila muestra el plan ("4 × 8-10", "5 · 3 · 1 · AMRAP", "Por
  serie") y el descanso; tocarla abre la hoja del ejercicio.
- **Hoja del ejercicio (nueva):** stepper de series (mantenido acelera), "Igual en todas" / "Por serie", reps con
  presets antes que teclado (8-10, AMRAP, …), en "Por serie" una fila por serie con ±, rangos o AMRAP y chips "Igualar
  a la serie 1", "Escalera −2", "5 · 3 · 1". La columna CARGA se ve pero queda reservada. Notas del ejercicio y
  "Quitar del día" están acá (ya no hay tacho al lado de las flechas).
- **Descanso (nueva hoja):** presets 0:45…5:00, ±15 s (mantenido acelera) y "Sin descanso" (no aparece la barra).
  Sin valor se muestra 2:00 atenuado, el default.
- **Elegir ejercicio:** "Crear ejercicio", chip "Propios", etiqueta PROPIO y menú ⋯ (Editar / Eliminar). Al guardar
  vuelve con el ejercicio preseleccionado y resaltado y un toast con "Editar". Eliminar uno ya usado lo archiva: deja
  de aparecer para agregar pero sigue en Progreso y en el historial.
- **Crear / editar ejercicio (nueva):** nombre + grupo; "Más detalles" abre equipo, músculos secundarios y notas o
  cues de técnica.
- **Entrenando:** placeholder de reps por serie (5, 3, 1, AMRAP), AMRAP a 16 pt, las cues debajo del nombre. ✓ con
  reps vacías: si el plan es un número lo carga; si es rango o AMRAP no completa la serie (el campo tiembla, toma el
  foco y vibra).

**El bug del título:** eran reales 3 de las 4 hipótesis: el doble guardado (`onSubmitEditing` + `onBlur` con un valor
viejo), el parpadeo al nombre anterior (se limpiaba el borrador antes de guardar) y el blur involuntario al
scrollear (`keyboardDismissMode="on-drag"`). La 3 (recarga pisando lo escrito) no ocurría así, pero quedó protegida.

**Cómo se migraron los datos:** la base pasa a la versión 2 al abrir la app, en una transacción. Cada ejercicio de
un día se convierte a una lista de series (`4 × "8 - 10"` → cuatro series "8-10"), con las reps normalizadas, las
vacías en "10", las series entre 1 y 20 y el descanso redondeado a pasos de 15 s (0 sigue siendo "Sin descanso";
uno positivo nunca pasa a 0). Los entrenamientos pasados no se tocan. Los backups viejos se importan convertidos.
Probado con datos reales de la versión anterior: Sentadilla 4 × "8 - 10" con 1:40 y nota pasó a 4 × 8-10 con 1:45 y
la nota intacta; el entrenamiento terminado siguió igual.

**Qué tenés que probar en el iPhone** (el navegador no lo puede validar):

- Las hojas: que abran a la altura correcta, que se cierren deslizando hacia abajo y que "Listo" guarde.
- El teclado numérico de reps con la barra de arriba (AMRAP, "–" para rangos, Siguiente).
- Mantener apretado ± en series, reps y descanso: que acelere y vibre suave.
- ✓ con un rango y reps vacías: que el campo tiemble, vibre y se abra el teclado en esa serie.
- El título del día: escribir y salir con "Listo", tocando afuera, scrolleando y con "atrás"; nunca debería
  volver al nombre viejo ni guardarse dos veces.
- Crear un ejercicio: el teclado en el formulario y el toast (que no tape el botón "Agregar").
- Nombres largos: que se corten con "…" sin romper las filas.

## SDK 58 (2026-11-17)

**Expo SDK 58** · React Native **0.88.1** · React 19.3 · TypeScript 6.0 · Node **26 LTS**. Versión de la app
**0.2.0**.

**Qué se rompió y cómo se arregló:** Expo Go de la App Store pasó a la SDK 58 y el proyecto estaba en la 57 ("Project
is incompatible with this version of Expo Go"). Se actualizó todo a SDK 58:

- refs con tipos de instancia por el TypeScript estricto de RN;
- la tab bar propia, adaptada a la nueva API de Expo Router;
- `File.write()`, que ahora es async (Exportar datos);
- `web.output: "single"` para la vista web.

El rediseño no cambió: el recorrido completo en el navegador (iPhone 393×852) da las mismas pantallas.

**Warnings:** 0 en typecheck, lint, tests, `expo export` (iOS y web), `expo-doctor` y el smoke test web. Quedan 2
avisos de `npm install` que no se pueden eliminar hoy (`eslint@9` y `glob@10`, por dependencias de terceros), ver
`DECISIONS.md`. Nuevo requisito permanente en `CLAUDE.md`: última tecnología, dependencias al día y cero warnings.

**Qué tenés que hacer:** actualizá **Expo Go** desde el App Store. Cuando el workflow publique el update (sale solo
al mergear), abrí expo.dev → gym-app → Updates → el update más nuevo de `preview` → **Preview** y escaneá el QR. Si
algún día vuelve a decir "incompatible", es otro salto de SDK: ver `docs/INSTALAR-EN-IPHONE.md` (A5).

## Para instalar en el iPhone (2026-11-16)

Guía completa: [INSTALAR-EN-IPHONE.md](INSTALAR-EN-IPHONE.md).

**Lo que tenés que correr una sola vez en la PC** (desde la raíz del repo):

```powershell
npm i -g eas-cli
eas login
cd apps/mobile
eas init                 # crea el proyecto en tu cuenta y agrega el projectId a app.json
eas update:configure     # agrega updates.url a app.json
git add app.json eas.json; git commit -m "chore: link EAS project"; git push
npm run update:preview   # primer update → abrilo en Expo Go desde expo.dev → Updates → Preview (QR)
```

Después, creá un token en expo.dev/settings/access-tokens y cargalo en GitHub como secret `EXPO_TOKEN`.

**Qué queda automatizado:** cada merge a `main` con CI verde dispara el workflow **EAS Update (preview)**,
que publica un update al branch `preview`. La próxima vez que abrís la app en Expo Go, tenés la versión
nueva. Sin `EXPO_TOKEN`, el workflow se saltea y queda en verde. Para TestFlight (con Apple Developer):
`npm run build:ios` y `npm run submit:ios` desde `apps/mobile`.

**Decisiones:**

- `runtimeVersion` usa la política `appVersion`: Expo Go la acepta desde el SDK 49 y sirve también para los
  builds reales (el runtime es la `version` de `app.json`). Si cambia una dependencia nativa, hay que subir
  `version` y hacer un build nuevo.
- Bundle ID / package `com.putallaznicolas.gymapp`. El número de build lo maneja EAS
  (`appVersionSource: "remote"`, `autoIncrement` en producción).
- No se inventó ningún `projectId`, Apple ID ni credencial: los genera tu cuenta (`eas init`, primer
  `eas build`). En `eas.json` → `submit.production.ios` hay dos valores `COMPLETAR_…` para cuando tengas App
  Store Connect.

## Reporte para la mañana (2026-10-15)

### Qué funciona

Todos los milestones de la V1 están mergeados en `main` con CI verde (typecheck, lint, formato, 198
tests de `packages/core`, `expo-doctor` y bundle de iOS).

- **Datos locales en SQLite** (`expo-sqlite`): migraciones versionadas, seed de 68 ejercicios en
  español, cada cambio se guarda al instante. Si cerrás la app en medio de un entrenamiento, al
  volver aparece "Continuar entrenamiento".
- **Hoy**: día sugerido de la rutina activa (rota al siguiente del último entrenado), Empezar /
  Elegir otro día, banner de entrenamiento en curso, últimos 3 entrenamientos.
- **Rutinas**: crear, renombrar, activar, duplicar, archivar, eliminar; días con ↑/↓; ejercicios
  planificados con series, reps en texto ("8-10", "AMRAP"), descanso y notas; buscador de ejercicios
  con filtros por grupo y creación de ejercicios propios.
- **Entrenando** (4.2): filas `# | Anterior | Kg | Reps | ✓`, kg precargado, ✓ guarda y avanza el
  foco, el ejercicio colapsa en verde al terminar, menú agregar/quitar serie y saltar, temporizador de
  descanso descartable, pantalla siempre encendida, confirmación al finalizar con series pendientes.
- **Resumen**: duración, series, volumen, ejercicios, mejor serie y PRs (peso y e1RM Epley), notas.
- **Progreso**: gráfico de mejor peso y e1RM por sesión, historial por ejercicio, entrenamientos y
  volumen por semana.
- **Perfil**: kg/lb (internamente todo en kg), aviso de datos locales, exportar JSON (share sheet),
  importar JSON con validación completa, versión de la app.

### Cómo probarlo (Windows + iPhone)

1. Instalá Expo Go en el iPhone (App Store).
2. En la PC: `git clone https://github.com/putallazNicolas/GymAppAI && cd GymAppAI && npm install`.
3. `cd apps/mobile && npx expo start` (si el iPhone no está en la misma red Wi-Fi que la PC, usá
   `npx expo start --tunnel`).
4. Escaneá el QR con la cámara del iPhone → se abre en Expo Go.

Tests del back: `npm test` desde la raíz.

### Qué conviene probar a mano en el iPhone (no se pudo desde la nube)

Nada se ejecutó en un dispositivo real: todo se verificó con typecheck, lint, tests y compilando el
bundle de iOS. Prioridades:

1. Flujo completo: Armá tu primera rutina → agregar día → agregar ejercicios → Empezar → completar
   series con ✓ (foco, colores, colapso) → Finalizar → Resumen → Guardar y volver.
2. Cerrar la app a mitad del entrenamiento y retomarla.
3. Teclados `decimal-pad`/`number-pad` y que el teclado no tape la fila activa (sobre todo la última serie del último ejercicio).
4. VoiceOver en tabs, filas de serie y ✓.
5. Exportar datos (share sheet) e importar ese mismo archivo.
6. Cambiar a lb y revisar Entrenando / Resumen / Progreso.

### Pendiente o con dudas

- Progreso agrupa "con historial" mirando los últimos 100 entrenamientos (rendimiento); ejercicios más viejos igual aparecen en el selector.
- Hoy se re-renderiza cada segundo mientras hay un entrenamiento en curso (cronómetro del banner).
- Orden de back cambiado (B3 antes que B2) y seed adelantado a B1 (ver DECISIONS).
- `expo-doctor` local falla 2 checks solo por falta de red en el entorno; en CI pasa completo.
- Sin "descartar entrenamiento" (no estaba en el spec): un entrenamiento empezado por error se
  finaliza igual.

### Decisiones que conviene revisar

Están todas en `docs/DECISIONS.md`. Las más relevantes para el producto:

- ✓ con reps vacías usa el primer número de lo planificado ("8-10" → 8).
- Un PR solo cuenta si supera todo lo anterior y existe historial previo del ejercicio.
- Semanas de lunes a domingo.
- Color primario azul; verde reservado para "completado".
- Catálogo de ejercicios no editable; solo los propios se editan/borran.

### Rediseño (dirección "A · Plataforma" de Claude Design)

**Estado:** todas las pantallas siguen el diseño: Hoy (P01/P02), Entrenando (P03), Resumen (P04),
Mis rutinas (P05), Armar rutina (P06), Armar día (P07), Elegir ejercicio (P08), Progreso (P09/P10) y
Perfil (P11), con los tokens de S1/S3, fuentes Barlow / Barlow Condensed, componentes de S2 y las
microinteracciones de S3 (reanimated + haptics, con fallback de movimiento reducido). El diseño está
copiado en `design/` y ESLint impide colores, tamaños y radios sueltos fuera de `src/theme/`.

**Cómo se verificó:** además de typecheck/lint/tests/bundle iOS, cada milestone se recorrió en el
navegador (build web de react-native-web) con Playwright en un viewport de iPhone 14 Pro (393×852),
comparando capturas con las artboards. `tools/web-preview/` tiene el servidor y un smoke test del flujo
completo. Para correrlo: `cd apps/mobile && npx expo export --platform web --output-dir ../../dist-web`,
`node tools/web-preview/serve.js "$PWD/dist-web" 8081` y `node tools/web-preview/smoke.cjs ./shots`.
La web es solo para probar: lo real es Expo Go en el iPhone.

**Choques diseño ↔ flujo (ganó `SCREENS.md`):**

- Placeholder de reps en Entrenando = reps planificadas (P03 usaba las de la última vez).
- Sin "SEMANA 1/4" en Hoy (periodización fuera de V1).
- Borrar día/ejercicio pide confirmación (el mockup no).
- Perfil muestra el aviso completo de datos locales (P11 lo acortaba).

**Bug encontrado probando en el navegador y corregido:** tocar ✓ rápido en varias series dejaba el
ejercicio sin colapsar (R2). También se corrigieron en el cierre la serie mostrada en el PR de peso del
Resumen y el formato de duración.

**No replicable en React Native (y qué se hizo):**

- Hover del gráfico (web) → cursor con arrastre (Gesture.Pan) y acciones de accesibilidad ajustables.
- `transform-origin` del menú → se emula con traslación.
- Halo de las "tres luces" y anillos del cursor → sombra (en Android no brilla) / círculos anidados.
- `text-transform: uppercase` en los campos de nombre puede no aplicarse en iOS nativo: el texto se
  guarda como se escribe.
- Las animaciones y gestos solo se vieron en web: **conviene mirarlos en el iPhone.**

| #                                                          | Milestone                            | Estado |
| ---------------------------------------------------------- | ------------------------------------ | ------ |
| —                                                          | M0 esqueleto (push directo a `main`) | ✅     |
| [#1](https://github.com/putallazNicolas/GymAppAI/pull/1)   | F1 tema, navegación y componentes    | ✅     |
| [#2](https://github.com/putallazNicolas/GymAppAI/pull/2)   | B1 repos en memoria + seed           | ✅     |
| [#3](https://github.com/putallazNicolas/GymAppAI/pull/3)   | Orquestador: ESLint `@/` + docs      | ✅     |
| [#4](https://github.com/putallazNicolas/GymAppAI/pull/4)   | F2 rutinas, días, elegir ejercicio   | ✅     |
| [#5](https://github.com/putallazNicolas/GymAppAI/pull/5)   | B3 servicios de dominio              | ✅     |
| [#6](https://github.com/putallazNicolas/GymAppAI/pull/6)   | Docs                                 | ✅     |
| [#7](https://github.com/putallazNicolas/GymAppAI/pull/7)   | B2 SQLite + migraciones              | ✅     |
| [#8](https://github.com/putallazNicolas/GymAppAI/pull/8)   | F3 Hoy, Entrenando, Resumen          | ✅     |
| [#9](https://github.com/putallazNicolas/GymAppAI/pull/9)   | B4 export/import endurecido          | ✅     |
| [#10](https://github.com/putallazNicolas/GymAppAI/pull/10) | Integración SQLite en la app         | ✅     |
| [#11](https://github.com/putallazNicolas/GymAppAI/pull/11) | F4 Progreso y Perfil                 | ✅     |
| [#12](https://github.com/putallazNicolas/GymAppAI/pull/12) | Test e2e del flujo completo          | ✅     |
| [#13](https://github.com/putallazNicolas/GymAppAI/pull/13) | F5 pulido y accesibilidad            | ✅     |
| [#14](https://github.com/putallazNicolas/GymAppAI/pull/14) | Reporte final y decisiones           | ✅     |
| [#15](https://github.com/putallazNicolas/GymAppAI/pull/15) | Importar diseño a `design/`          | ✅     |
| [#16](https://github.com/putallazNicolas/GymAppAI/pull/16) | R1 tokens, fuentes y componentes     | ✅     |
| [#17](https://github.com/putallazNicolas/GymAppAI/pull/17) | Vista web + smoke test Playwright    | ✅     |
| [#18](https://github.com/putallazNicolas/GymAppAI/pull/18) | R3 rutinas, día, elegir ejercicio    | ✅     |
| [#19](https://github.com/putallazNicolas/GymAppAI/pull/19) | R2 Hoy, Entrenando, Resumen          | ✅     |
| [#20](https://github.com/putallazNicolas/GymAppAI/pull/20) | R4 Progreso y Perfil                 | ✅     |
| (este)                                                     | Cierre del rediseño                  | ✅     |

## Panel · armador web (`feat/panel-armador`, 2026-12-16)

- `app/programas/index.tsx` (lista: buscar con `/`, «Programa nuevo», ⋯ Abrir / Duplicar / Archivar) y `app/programas/[routineId].tsx` (W4: días en columnas, celdas con Tab/Enter, copiar/pegar entre días, duplicar día y rutina, deshacer con ⌘Z o el cartel, panel lateral). Lógica en `lib/panel/` (`builder.ts` ampliado, `keys.ts`, `useBuilder.ts`, `programList.ts`); piezas en `components/panel/Builder*.tsx` y `ExercisePickerDialog.tsx`. El teléfono no cambia: fuera del panel las dos rutas redirigen a `/rutinas`.
- Verificación: `docs/verificacion/panel-armador/` (1440 y 1024). Mirar en el navegador real: Tab y Enter en las celdas (probado con Playwright a velocidad humana).
- «Asignar a alumnos» abre `AssignDialog` desde el armador y desde el ⋯ de la lista; el contador de Programas se refresca con `countersBus`.
- Consumo: 0 subagentes.

## Panel · verificación final (`docs/panel-verificacion`, 2026-12-16)

- `tools/design-compare/w6.cjs` (W6 solo teclado) y `panel-sweep.cjs` (barrido a 1440 y 1024); resultados y lista «Mirar en el navegador del dueño» en `docs/verificacion/panel-final/README.md`.
- Consumo: 0 subagentes.
