# Diseño · Dirección "A · Plataforma"

Copia del canvas de Claude Design **"Gym App Rediseño"** (página "Ajustes UX" agregada el 2026-11-17, versión `1794918701-acd6`;
página "Marca" agregada el 2026-11-18, versión `1794969608-9c5a`; L4 y S5 actualizados: versión `1795047098-c39a`; página "Ajustes Hoy" con L5 y S5 actualizado: versión
`1795051619-da87`; página "Flexibilidad" con F1, F1b y S6: versión `1795569031-9fa5`; página "En el gym" con G1, G2,
G3 y S7: versión `1795903944-5396`; página "Superseries" con SS1–SS4 y S8: versión `1795976603-bc54`; página "Accesorios" con AC1–AC5 y S9: versión
`1796216235-9fce`; página "Notas" con N1–N4 y S10: versión `1796516258-f54f`; página "Cuenta" con A1–A10 y S11: versión `1796777040-611d`; página "Profe" con P1–P11 y S12: versión `1796959855-3fc3`)
(`https://claude.ai/artifact/GRHkNGiBdDzJVLgxnrFNec`, versión `1792031927-2d26`), para que los agentes
lo tengan en el repo. Cada `.dc.html` es HTML con CSS inline: los valores exactos (colores, tamaños,
pesos, radios, espaciados y textos) están ahí. Abrilos como texto; no hace falta renderizarlos.

## Fuentes de verdad

- **Visual** (colores, tipografía, espaciado, jerarquía, textos): este diseño.
- **Comportamiento y flujo**: `docs/SCREENS.md`. Si chocan, gana `SCREENS.md` (sobre todo 4.2,
  Entrenando, que está cerrado). Los choques se anotan en `docs/DECISIONS.md` y abajo.
- **Textos**: se copian tal cual del diseño, salvo que muestren algo fuera del alcance V1.

## Mapa de artboards

| Archivo                             | Pantalla                                                                                                                                                                                                       | Ruta en la app                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `P01-Hoy.dc.html`                   | Hoy con datos + banner "Continuar entrenamiento"                                                                                                                                                               | `(tabs)/index`                                         |
| `P02-Hoy-Vacio.dc.html`             | Hoy, estado vacío                                                                                                                                                                                              | `(tabs)/index`                                         |
| `P03-Entrenando.dc.html`            | Entrenando (prototipo interactivo, **referencia principal**; su `<script>` muestra la lógica de estados)                                                                                                       | `entrenando/[workoutId]`                               |
| `P04-Resumen.dc.html`               | Resumen con PR nuevo                                                                                                                                                                                           | `resumen/[workoutId]`                                  |
| `P05-Rutinas.dc.html`               | Mis rutinas, con el menú de rutina abierto                                                                                                                                                                     | `(tabs)/rutinas`                                       |
| `P06-Armar-Rutina.dc.html`          | Armar rutina                                                                                                                                                                                                   | `rutina/[routineId]`                                   |
| `P07-Armar-Dia.dc.html`             | Armar día                                                                                                                                                                                                      | `rutina/dia/[dayId]`                                   |
| `P08-Elegir-Ejercicio.dc.html`      | Elegir ejercicio, selección múltiple                                                                                                                                                                           | `elegir-ejercicio`                                     |
| `P09-Progreso.dc.html`              | Progreso con datos (gráfico interactivo)                                                                                                                                                                       | `(tabs)/progreso`                                      |
| `P10-Progreso-Vacio.dc.html`        | Progreso, estado vacío                                                                                                                                                                                         | `(tabs)/progreso`                                      |
| `P11-Perfil.dc.html`                | Perfil                                                                                                                                                                                                         | `(tabs)/perfil`                                        |
| `S1-Tokens.dc.html`                 | Tokens: color, tipografía, espaciado, radios, elevación                                                                                                                                                        | `src/theme/`                                           |
| `S2-Componentes.dc.html`            | Componentes: botones, card, inputs, fila de serie (estados), chip, tab bar, header, banner, vacío, diálogo, menú                                                                                               | `src/components/`                                      |
| `S3-Implementacion.dc.html`         | Notas para React Native: `theme.ts` listo, fuentes, dependencias, **tabla de microinteracciones**                                                                                                              | —                                                      |
| `S4-Notas-UX.dc.html`               | **Ajustes UX: notas para el desarrollador** (componentes, implementación en Expo Go, datos nuevos, bug del título). Referencia principal de los Ajustes UX                                                     | —                                                      |
| `P06b-Armar-Rutina.dc.html`         | Ajustes UX · Armar rutina con título editable (prototipo)                                                                                                                                                      | `rutina/[routineId]`                                   |
| `P06c-Titulo-Estados.dc.html`       | Ajustes UX · Estados del título: normal, editando, vacío, error, largo, día recién creado                                                                                                                      | (componente)                                           |
| `P07b-Armar-Dia.dc.html`            | Ajustes UX · Armar día con lista cerrada (simple y por serie)                                                                                                                                                  | `rutina/dia/[dayId]`                                   |
| `P07c-Editar-Ejercicio.dc.html`     | Ajustes UX · Hoja de edición: series, reps y descanso (prototipo)                                                                                                                                              | hoja (modal)                                           |
| `P07c2-Estados.dc.html`             | Ajustes UX · Estados y transiciones de la hoja                                                                                                                                                                 | hoja (modal)                                           |
| `P07d-Descanso.dc.html`             | Ajustes UX · Selector de descanso: presets + ±15 s                                                                                                                                                             | hoja (modal)                                           |
| `P08b-Crear-Ejercicio.dc.html`      | Ajustes UX · Crear ejercicio (prototipo); sin los campos "(propuesta)"                                                                                                                                         | modal                                                  |
| `P08c-Ejercicio-Propio.dc.html`     | Ajustes UX · Ejercicio propio en la lista, edición y toast                                                                                                                                                     | `elegir-ejercicio`                                     |
| `P03b-Entrenando.dc.html`           | Ajustes UX · Entrenando con reps planificadas por serie                                                                                                                                                        | `entrenando/[workoutId]`                               |
| `S5-Notas-Marca.dc.html`            | **Marca Kalk: notas para el desarrollador** (qué archivo va en cada lugar, `app.json`, componentes SVG, tokens, splash, textos, qué se valida en Expo Go). Referencia principal de la marca                    | —                                                      |
| `L1-Revision-Logo.dc.html`          | Marca · Revisión del logo B3: reglas del naranja, hueso como token, tamaño mínimo del wordmark (16 px), viewBox 232                                                                                            | —                                                      |
| `L2-Icono-y-Splash.dc.html`         | Marca · Ícono (claro, oscuro, tintado), splash nativo, réplica de carga y transición a Hoy                                                                                                                     | `app.json`, `_layout`                                  |
| `L3-Marca-en-la-App.dc.html`        | Marca · Dónde va la marca (Hoy, Hoy vacío, Acerca de Kalk) y dónde no; tabla de textos que cambian                                                                                                             | `(tabs)/index`, `perfil`                               |
| `L4-Marca-en-Hoy.dc.html`           | Marca · Marca en Hoy: tres opciones; la elegida es la **B · la K firma, el saludo manda**. También «Acerca de Kalk» con el ícono solo (aprobado)                                                               | `(tabs)/index`                                         |
| `L5-Hoy-y-Navegacion.dc.html`       | Ajustes Hoy · Hoy **opción 1** (KALK arriba y titular según el estado) y navegación de stack **opción A** (solo la flecha)                                                                                     | `(tabs)/index`, `_layout`                              |
| `S6-Notas-Flexibilidad.dc.html`     | **Flexibilidad: notas para el desarrollador** (decisiones, componentes, datos nuevos, récords calculados, «Actualizar <día>», notificaciones, textos ES/EN, Expo Go). Referencia principal                     | —                                                      |
| `F1-Entrenamiento-Flexible.dc.html` | Flexibilidad · Borrar y descartar (1A–1F), entreno libre (2A–2E), modificar sobre la marcha (3A–3E; **3D descartada**), aviso de descanso (4A–4C)                                                              | Hoy, Entrenando, Resumen, Perfil                       |
| `F1b-Prototipo-Flexible.dc.html`    | Flexibilidad · Prototipo de + Serie, quitar, agregar ejercicio y la card del Resumen                                                                                                                           | `entrenando/[workoutId]`                               |
| `S7-Notas-Gym.dc.html`              | **En el gym: notas para el desarrollador** (decisiones G1/G2, componentes, datos v4, récords de tiempo, export y migración, cronómetro, lugar para superseries, Expo Go). Referencia principal                 | —                                                      |
| `G1-Agregar-en-el-gym.dc.html`      | En el gym · Agregar un ejercicio entre series (la parte de **propuesta** es la referencia)                                                                                                                     | Entrenando                                             |
| `G2-Ejercicios-por-tiempo.dc.html`  | En el gym · Ejercicios por tiempo (**variante B descartada**)                                                                                                                                                  | Entrenando, Armar día, Resumen, Progreso               |
| `S8-Notas-Superseries.dc.html`      | **Superseries y circuitos: notas para el desarrollador** (decisiones SS-1 a SS-5, reglas del grupo, componentes, datos v5, migración, export, sincronización V2, Expo Go, casos borde). Referencia principal   | —                                                      |
| `SS1-Armar.dc.html`                 | Superseries · Agrupar en Armar día (botón «Agrupar», PlannedGroupBox, GroupSheet)                                                                                                                              | Armar día                                              |
| `SS2-Entrenando.dc.html`            | Superseries · Entrenando: **la planilla (c), `GroupTable`, es la vista aprobada**; (a), (b) y (d) descartadas                                                                                                  | Entrenando                                             |
| `SS3-Sobre-la-marcha.dc.html`       | Superseries · Agrupar en el gym y Resumen (vale la **lógica**; la card del grupo está dibujada con la vista (a), descartada: el dibujo es el de SS2 c)                                                         | Entrenando, Resumen                                    |
| `SS4-Prototipo-Superserie.dc.html`  | Superseries · Prototipo del foco y los descansos (lógica; dibujo con la vista a, descartada)                                                                                                                   | `entrenando/[workoutId]`                               |
| `S9-Notas-Accesorios.dc.html`       | **Accesorios por serie y pista de deslizar: notas para el desarrollador** (decisiones AC-1 a AC-5, arrastre, componentes, datos v6, PRs por combinación, migración, export, V2, Expo Go). Referencia principal | —                                                      |
| `AC1-Perfil.dc.html`                | Accesorios · Perfil: switch "Accesorios por serie", lista para elegir, crear accesorio                                                                                                                         | `(tabs)/perfil`                                        |
| `AC2-En-la-serie.dc.html`           | Accesorios · En la serie (0, 1 y 3), por tiempo, superserie, ⋯ del ejercicio; **solo el tratamiento (a)**                                                                                                      | Entrenando                                             |
| `AC3-Resumen-e-historial.dc.html`   | Accesorios · Resumen, detalle del entreno y filtro de Progreso (AC-4b)                                                                                                                                         | Resumen, Hoy, Progreso                                 |
| `AC4-Pista-deslizar.dc.html`        | Pista de deslizar: texto con ícono y la fila que asoma (AC-5a)                                                                                                                                                 | Entrenando, `(tabs)/index`                             |
| `AC5-Prototipo-Accesorios.dc.html`  | Accesorios · Prototipo del toque y el arrastre; **vale solo la variante (a) Borde naranja**                                                                                                                    | Entrenando                                             |
| `S10-Notas-Notas.dc.html`           | **Notas por ejercicio: notas para el desarrollador** (decisiones N-1 a N-5, PinnedNote, LastTimeNote, CardFooter, NoteComposer, datos v7, migración, export). Referencia principal                             | —                                                      |
| `A1-Bienvenida.dc.html`             | A1 Bienvenida (sin Apple, con Apple, Android, desde la V1.1)                                                                                                                                                   | `cuenta/bienvenida`                                    |
| `A2-Email.dc.html`                  | A2 Email (iPhone, Apple, Android, email largo, sin señal)                                                                                                                                                      | `cuenta/email`                                         |
| `A3-Codigo.dc.html`                 | A3 Código (teclado, portapapeles de Android, verificando, incorrecto, vencido, demasiados intentos, sin señal)                                                                                                 | `cuenta/codigo`                                        |
| `A4-Pasando-datos.dc.html`          | A4 Pasando tus datos / Bajando tu cuenta / se juntaron                                                                                                                                                         | `cuenta/datos`                                         |
| `A5-Sincronizacion.dc.html`         | A5 Indicador de sincronización en Hoy (C-1a) y SyncSheet                                                                                                                                                       | `(tabs)/index`                                         |
| `A6-Perfil-Cuenta.dc.html`          | A6 Perfil → Cuenta, cerrar sesión y borrar cuenta                                                                                                                                                              | `cuenta/index`                                         |
| `A7-Margen.dc.html`                 | A7 Margen de 3 entrenos (C-2a): línea en Hoy, recuadro en el Resumen, AccountGate, sin señal                                                                                                                   | `(tabs)/index`, `resumen/[workoutId]`, `cuenta/pedido` |
| `A8-Descanso-afuera.dc.html`        | A8 Descanso fuera de la app (Live Activity, notificación en curso). **No va en la etapa 2** (app propia)                                                                                                       | —                                                      |
| `A9-Privacidad.dc.html`             | A9 Privacidad                                                                                                                                                                                                  | `cuenta/privacidad`                                    |
| `A10-Prototipo-Cuenta.dc.html`      | A10 Prototipo del recorrido de cuenta, con el botón «sin señal»                                                                                                                                                | —                                                      |
| `S11-Cuenta.dc.html`                | **Cuenta: notas para el desarrollador** (C-1 a C-3, recorrido, componentes y tamaños, textos, datos). Referencia principal                                                                                     | —                                                      |
| `N1-Nota-fija.dc.html`              | Notas · Nota fija en Entrenando (PinnedNote) y su hoja                                                                                                                                                         | Entrenando, Armar día                                  |
| `N2-Nota-del-dia.dc.html`           | Notas · Nota de hoy (botón al lado de «+ Serie», ExerciseDoneRow, «La última vez»); la alternativa de solo Resumen queda descartada                                                                            | Entrenando                                             |
| `N3-Donde-se-ven.dc.html`           | Notas · Resumen, detalle del entreno y Progreso                                                                                                                                                                | Resumen, Hoy, Progreso                                 |
| `N4-Prototipo-Notas.dc.html`        | Notas · Prototipo de la hoja, los atajos y lo que pasa al cerrar                                                                                                                                               | Entrenando                                             |
| `G3-Prototipo-Gym.dc.html`          | En el gym · Prototipo de agregar rápido y cronómetro por serie                                                                                                                                                 | `entrenando/[workoutId]`                               |
| `P1-Modo-profe.dc.html`             | Profe · «Soy profe» (ProfeIntroSheet) y la pestaña «Alumnos» (TabBar de 5)                                                                                                                                     | `(tabs)/alumnos`, `perfil`                             |
| `P2-Invitar.dc.html`                | Profe · Invitar alumno (InviteScreen) y la lista de invitaciones con sus estados (InviteList)                                                                                                                  | `profe/invitar`                                        |
| `P3-Aceptar.dc.html`                | Alumno · Aceptar invitación (AcceptInvite: sin cuenta, con otro profe, vencida) y Escribir código (CodeEntry)                                                                                                  | `invitacion/[code]`, `perfil/codigo`                   |
| `P4-Mis-alumnos.dc.html`            | Profe · Mis alumnos (StudentList, WeekSummary, WeekDots, vacío, buscador)                                                                                                                                      | `(tabs)/alumnos`                                       |
| `P5-Ficha-alumno.dc.html`           | Profe · Ficha del alumno (StudentProfile: Entrenos, Rutinas, Progreso, Récords) y detalle con lo que cambió (WorkoutDiff)                                                                                      | `alumno/[studentId]`                                   |
| `P6-Asignar.dc.html`                | Profe · Asignar a alumnos (AssignSheet, AssignReview, ajustar por alumno, semana de inicio)                                                                                                                    | `profe/asignar/[routineId]`                            |
| `P7-Programa-alumno.dc.html`        | Alumno · Programa del profe (CoachBadge, solo lectura, «Duplicar como rutina mía», NewProgramCard en Hoy)                                                                                                      | `rutina/[routineId]`, `(tabs)/index`                   |
| `P8-Comentarios.dc.html`            | Comentarios (CommentComposer sobre el teclado, CoachComment en el entreno y el Resumen, «Lucía comentó» en Hoy)                                                                                                | `alumno/[studentId]/entreno/[workoutId]`               |
| `P9-Cortar-vinculo.dc.html`         | Cortar el vínculo desde los dos lados (MyCoaches, Quitar alumno, aviso en Rutinas)                                                                                                                             | `perfil/profes`                                        |
| `P10-Avisos.dc.html`                | Avisos. **No va en esta etapa** (llegan con la app propia)                                                                                                                                                     | —                                                      |
| `P11-Prototipo-Profe.dc.html`       | Prototipo del recorrido invitar → aceptar → asignar → entrenar → comentar                                                                                                                                      | —                                                      |
| `S12-Profe.dc.html`                 | **Profe y alumno: notas para el desarrollador** (P-1a a P-5a, reglas, componentes y tamaños, datos). Referencia principal                                                                                      | —                                                      |
| `Main.dc.html`                      | Exploración de Entrenando (referencia extra)                                                                                                                                                                   | —                                                      |
| `canvas.json`                       | Índice del canvas                                                                                                                                                                                              | —                                                      |

Las exploraciones B y C de la página "Direcciones" no se copiaron: no se usan.

## Reglas del sistema (resumen de S1 y S3)

- **Ningún hex, `rgba()`, `fontSize`, `lineHeight`, `letterSpacing`, `borderRadius` ni `fontWeight`
  literal fuera de `apps/mobile/src/theme/`.** ESLint lo controla (`no-restricted-syntax`).
- **Colores con significado:** verde (`success`) solo para lo completado; dorado (`record`) solo para
  PRs; naranja (`accent`) para la acción principal y el foco (una acción naranja llena por pantalla);
  `danger` siempre acompañado de ícono.
- **Texto sobre naranja, verde, dorado o rojo: siempre `onAccent` (#0B0B0C).** El blanco no llega a 4,5:1.
- **Tipografía:** Barlow Condensed (500/700/800) para números y títulos, con
  `fontVariant: ['tabular-nums']`; Barlow (400–800) para el resto. En RN cada peso es una familia:
  usá `fontFamily` (`BarlowCondensed_700Bold`, …), **nunca `fontWeight`**. Se cargan con
  `@expo-google-fonts/barlow-condensed` y `@expo-google-fonts/barlow`, con splash hasta que estén.
- **Espaciado** base 4 (xs 4 · sm 8 · md 12 · lg 16 margen lateral · xl 20 · xxl 24 · xxxl 32).
- **Radios:** sm 8 inputs · md 10 filas y check · lg 14 botones y cards · xl 16 card de ejercicio ·
  xxl 20 diálogos y descanso · pill.
- **Táctil:** ≥ 44 pt (hitSlop en íconos de 20 px); fila de serie 52 pt (56 en foco); CTA 56 pt.
- **Elevación:** e0 = `surface` + `border`; e1 = `surfaceRaised` + `borderRaised`; e2 (flotantes:
  descanso, menú, diálogo) = e1 + sombra 0/16/40 al 70 %.
- **Íconos:** de trazo, sin emojis; el ✓ con trazo grueso. SVG propios con `react-native-svg`
  (los paths están en las artboards) o `@expo/vector-icons`.
- **Animaciones:** tabla de S3 (duraciones, curvas y haptics) con `react-native-reanimated`; con
  `useReducedMotion()` solo fundidos de 150 ms.
- **Dependencias (todas en Expo Go):** `react-native-reanimated`, `react-native-gesture-handler`,
  `react-native-svg`, `expo-linear-gradient`, `expo-haptics`, `@expo-google-fonts/*`. Sin blur ni
  sombras de color; degradés solo verticales de dos stops.

## Choques diseño ↔ `SCREENS.md` (resueltos a favor del flujo)

1. **Placeholder de reps en Entrenando:** el prototipo P03 usa lo de la última vez; `SCREENS.md` 4.2
   dice "Reps muestra lo planificado como placeholder". → Placeholder = reps planificadas. Al ✓ con
   reps vacías se sigue usando el primer número de lo planificado (decisión F3).
2. **"SEMANA 1/4" en el header de Hoy (P01):** implica periodización por bloques, fuera de V1. → Se
   omite.
3. **"ÚLTIMAS 12 SEMANAS" en Progreso (P09):** sin choque; se usa `getWeeklyStats(12)`.
4. **Badge "PR" en vivo en una serie (P03):** no está en `SCREENS.md` pero no cambia el flujo; se
   calcula en el cliente con el mejor e1RM histórico (`getExerciseProgress`). Se implementa.
5. **Descanso con "+15 s", "A LA BARRA" y cierre a los 5 s:** amplía la propuesta de temporizador; se
   implementa tal cual el diseño (sigue siendo no bloqueante y descartable).

## Marca Kalk (resumen de L1 y S5)

- El logo **nunca** se escribe con una tipografía: `KalkWordmark` y `KalkMark` (`react-native-svg`), con
  `accessibilityLabel="Kalk"`, 16 px de alto mínimo y nunca dentro de un `Pressable`.
- Dentro de pantallas con acciones, la marca va **una tinta hueso** (`tone="mono"`). A color (brazo naranja)
  solo en el ícono, el splash y «Acerca de Kalk». En Hoy va el wordmark centrado arriba, en hueso, a 20 pt
  (`L5` opción 1).
- Colores de marca en `brand.*` (`bone`, `signal`, `ink`), literales y separados de `colors.*`.
- Fuentes del ícono en `apps/mobile/assets/brand/src/icono/`. El viewBox del wordmark es `0 0 232 52`
  (el paquete de marketing v1.0 dice 230 y recorta la punta de la última K).
