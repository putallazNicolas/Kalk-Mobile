# Pantallas — fuente de verdad del front

> Copia fiel de la especificación del dueño del producto. Las partes marcadas **(propuesta)** no fueron
> decididas por el dueño: implementalas simples y quedan registradas en `DECISIONS.md`.

## Navegación

Tabs inferiores **Hoy · Rutinas · Progreso · Perfil**. **Entrenando** abre a pantalla completa, fuera de los
tabs. **Resumen** aparece al finalizar el entrenamiento.

Pantallas de stack (Armar rutina, Armar día, Elegir ejercicio, Crear/Editar ejercicio, Elegir día, Resumen):
header nativo con **solo el chevron** de atrás, en hueso, sin texto ni título en la barra (`design/L5`, opción
A). El título grande vive en el contenido, 8 pt debajo de la barra. Las acciones del header van a la derecha.
Las hojas de edición no llevan este header.

## Estilo

- Tema oscuro por defecto y **verde** como color de "completado".
- Objetivos táctiles grandes (se usa con las manos ocupadas en el gimnasio). Mínimo 48×48 pt; acciones
  principales ≥ 56 pt de alto.
- Tokens de diseño centralizados en un archivo de tema (`apps/mobile/src/theme/`).
- Cada pantalla tiene **estado vacío**, **estado de carga** y **estado de error**.
- UI en español rioplatense (voseo: "Elegí", "Agregá"). Código en inglés.
- Pesos: se guardan siempre en kg; se muestran en la unidad elegida en Perfil (kg/lb).

## 4.1 Hoy (home)

- Header (`design/L5`, opción 1): `KalkWordmark` hueso de 20 pt centrado arriba (no se toca) y, 18 pt abajo, un
  **titular según el estado** (sin fecha ni saludo): "HOY TOCA" + el día sugerido + "Último entreno hace N días"
  (y el PR de los últimos 14 días, si hay); "QUEDÓ A MEDIAS" + el entreno + avance y cuándo empezó; "PRIMER PASO"
  - "Armá tu rutina". A la derecha, con rutina activa, el medidor "SEMANA x/N": entrenamientos terminados esta
    semana (lunes a domingo) sobre los días de la rutina.
- Card del día sin el título grande (está en el titular). Con un entreno a medias, el nombre a 30 pt y "Empezar
  <día>" como botón secundario: el único naranja lleno es "Continuar". Estado vacío: la card sin título ni frase.
- Card "Entrenamiento de hoy" con el día sugerido de la rutina activa (nombre del día y lista corta de
  ejercicios), botón grande **Empezar** y un link **"Elegir otro día"**.
- Si hay un entrenamiento sin finalizar, un banner **"Continuar entrenamiento"** arriba de todo.
- Últimos 3 entrenamientos (fecha, día, duración, volumen). Al tocar uno se ve su resumen.
- Estado vacío (sin rutinas): CTA **"Armá tu primera rutina"** que lleva a Armar rutina. Frase: "Armá tu
  primera rutina y **Kalk** te sugiere qué entrenar cada día."
- **Entreno libre** (`design/F1` 2A/2B): fila de 60 pt "Entreno libre" debajo de la card del día; con Hoy vacía, botón
  secundario debajo de "Armá tu primera rutina". Abre Entrenando vacío.
- **Historial:** deslizar una fila de "Últimos entrenamientos" a la izquierda muestra "Eliminar" (deslizar hasta el
  fondo ejecuta). Diálogo con el impacto en los récords y toast "Deshacer" de 5 s (`design/F1` 1D–1F). Los entrenos
  libres llevan el tag gris LIBRE.

## 4.2 Entrenando (entrenamiento activo) — decisiones CERRADAS

- Header: nombre del día, cronómetro de tiempo transcurrido y botón **Finalizar**.
- Lista de ejercicios en orden. El ejercicio actual va expandido y muestra:
  - El nombre y lo planificado (por ejemplo "4 × 8-10").
  - Todas sus series a la vez, una fila por serie: `# | Anterior | Kg | Reps | ✓`.
  - "Anterior" es lo que se hizo en esa serie la última vez.
  - Kg viene precargado con el valor anterior o con la serie previa. Reps muestra como placeholder **lo
    planificado para esa serie** (`plannedSetReps[i]`; una serie agregada de más repite el último valor). Si
    no es numérico (AMRAP), el placeholder va a 16 pt. _(Ajustes UX, `design/P03b`.)_
  - Las notas del ejercicio (cues) se muestran en la card del ejercicio actual.
  - Teclado numérico: `decimal-pad` para kg y `number-pad` para reps.
- Botón de check compacto por fila. **NO** va un botón grande de "Cargar serie".
- ✓ con las reps vacías: si lo planificado para esa serie es un número, se carga ese número. Si es un rango
  ("8-10") o AMRAP, **no se completa**: el campo de reps tiembla (2 × 240 ms), recibe el foco y vibra con un
  aviso (`notificationAsync(Warning)`). _(Decisión del dueño al aprobar el diseño de Ajustes UX.)_
- ✓ con los kg vacíos: en un ejercicio con carga (barra, mancuernas, máquina, polea, pesa rusa) **no se
  completa**: el campo de kg tiembla, recibe el foco y vibra, igual que las reps. Peso corporal, banda,
  "otro", cardio y los ejercicios sin equipo se completan sin kg. El "0" del campo es solo el placeholder.
- Al tocar ✓: la fila queda verde, se guarda al instante, **se cierra el teclado** y el foco avanza
  automáticamente a la siguiente serie **de forma visual** (marco naranja, sin abrir el teclado; tocar el
  campo lo abre). _(Decisión del dueño, 2026-10-15.)_
- Cuando se completan todas las series, el ejercicio colapsa a un título verde con ✓ y se expande el
  siguiente. Tocar un ejercicio colapsado lo vuelve a abrir para editarlo.
- Con todo completo aparece la card **"SESIÓN COMPLETA"** (etiqueta verde) con un título de datos reales:
  "3 ejercicios · 14 series · 4.720 kg" en la unidad del usuario, sin el volumen si es 0. Sin frases
  motivacionales. Abajo, "Finalizar y ver resumen".
- Quitar una serie deslizándola: el gesto arranca recién con 20 pt horizontales y se cancela si el dedo
  se mueve 12 pt en vertical antes (scrollear nunca arrastra una fila). Se decide al soltar: más de media
  pantalla la quita (con "Deshacer" 5 s); más de media acción deja "Quitar" a la vista; menos, vuelve. El
  rojo solo se ve en la acción, mientras la fila está corrida; la fila completada tiene fondo opaco.
- Menú por ejercicio: agregar serie, quitar serie y saltar ejercicio.
- Después de **cada** ✓ aparece abajo la barra de descanso no bloqueante (como en `design/P03`): cuenta
  regresiva de `restSeconds` del ejercicio o **2:00 por defecto** si no tiene, "+15 s", descartable. Si el
  ejercicio tiene `restSeconds = 0` ("Sin descanso"), no aparece.
  Se puede apagar en Perfil ("Temporizador de descanso"). _(Decisión del dueño, 2026-10-15.)_
- Pantalla siempre encendida mientras se entrena (`expo-keep-awake`).
- Finalizar: si quedan series sin completar, se confirma con un diálogo. Después va al Resumen.

### Flexibilidad (`design/S6`, `F1`; se suma a lo cerrado de arriba, que no cambia)

- **⋯ arriba** (44 pt, borde `borderStrong`, a la izquierda de "Finalizar"): Agregar ejercicio · Reordenar ejercicios
  · Descartar entrenamiento. **Descartar** pide confirmación si hay series hechas y borra el entreno de verdad (nunca
  llegó al historial). Finalizar sin ninguna serie hecha ofrece descartarlo (1C).
- **Entreno libre vacío** (2C): card punteada "Sumá el primer ejercicio" con el botón primario; "Finalizar" con
  borde gris mientras no haya series.
- **Modificar sobre la marcha** (3A–3C): "+ Serie" punteado al pie de la card en curso (la nueva usa kg y reps de la
  última); deslizar una serie a la izquierda para "Quitar"; ⋯ en la card en curso y pulsación larga (400 ms) en los
  demás ejercicios: Agregar serie · Reemplazar ejercicio · Mover arriba · Mover abajo · Quitar ejercicio. Reordenar
  en una hoja con ↑/↓ (los terminados quedan arriba). Un ejercicio agregado entra **después del actual**, con el tag
  gris AGREGADO; una serie agregada muestra AGREGADA mientras está pendiente. Quitar una serie o un ejercicio sin
  series hechas muestra el toast "Deshacer".
- **Aviso de fin de descanso** (4A): en el primer descanso, una tarjeta flotante encima del temporizador ofrece
  "Activar aviso" / "Ahora no" (no bloquea el temporizador). Con el aviso activo, al empezar cada descanso se programa
  una notificación local; se cancela si el descanso se cierra, se completa otra serie, o se finaliza o descarta el
  entreno. Con la app abierta no se muestra (ya están el haptic y "A LA BARRA").

### En el gym (`design/S7`, `G1`, `G2`, `G3`; se suma a lo de arriba, que no cambia)

- **Agregar ejercicio = `QuickAddSheet`** (solo en Entrenando; P08 sigue igual para armar rutinas): hoja con
  buscador **enfocado y teclado abierto**; sin texto, "Recientes" (hasta 8, `RecentExerciseRow` de 58 pt: nombre,
  cómo lo hiciste la última vez —"3 × 10 · 30 kg" o "3 × 0:45"—, cuándo —"jue 8"— y un + de 32 pt; toda la fila es
  el botón; tag TIEMPO en los de tiempo). Con texto, coincidencias sin acentos ni mayúsculas y "Crear «…»" si no hay
  una exacta. **Un toque agrega y cierra**, con las series de la última vez (o una si es nuevo). "Varios" abre P08.
- **Crear sin salir** (`QuickCreateInline`): card dentro de la hoja con el nombre ya escrito, chips de grupo
  opcionales, `TrackingTypeControl` y "Crear y agregar". Crea un ejercicio PROPIO.
- **Toast "agregado"**: "Zancadas: 3 series como el jue 8" + "Deshacer" (saca el ejercicio), 3 s.
- **Después de agregar** (S7 §5): entra después del actual; si el actual está terminado, el agregado pasa a ser el
  actual (FadeInDown, scrollTo, primera serie en foco con la última vez como placeholder, sin abrir el teclado). Si
  el actual tiene series pendientes, queda como "Siguiente".
- **Entreno libre** arranca con la `QuickAddSheet` abierta y, mientras no tenga ejercicios, "Repetir un entreno
  libre" (`RepeatFreeWorkoutRow`, los últimos dos: carga sus ejercicios con la cantidad de series que tuvieron).
- **Ejercicios por tiempo** (`TimeSetRow`): columnas # · ANTERIOR · (KG si suma peso) · TIEMPO · botón. Estados:
  pendiente, lista (▶ 56 × 44), corriendo (la fila crece, cuenta hacia arriba en 44 pt, barra hacia el objetivo y
  "Listo" naranja lleno) y hecha (verde). Se mide con marcas de tiempo (`Date.now()`), no con ticks. Al llegar al
  objetivo: `notificationAsync(Success)`, barra y label en verde ("OBJETIVO CUMPLIDO"), sigue contando; con el aviso
  de S6 activo y el teléfono bloqueado, notificación local "Objetivo cumplido · Plancha 0:45" / "Target reached ·
  Plank 0:45". "Listo" guarda, completa y arranca el descanso. Mientras corre, las demás series del ejercicio quedan
  al 60 % y no se tocan. Tocar la celda TIEMPO abre `TimeInput` (number-pad que acomoda los dígitos: 5 → 0:05,
  52 → 0:52, 130 → 1:30, hasta 59:59; vacío vuelve al anterior).
- **Un solo reloj a la vez:** `RestTimer.start(seconds, reason)` (`reason: 'set'` por ahora). Si arranca un
  cronómetro de serie, el descanso se cierra y se cancela su notificación.
- Tiempo siempre en **m:ss** (0:45, 1:30, 12:05), nunca "45 s".
- **Superseries: no entran.** Queda el lugar (S7 §7): `reason` en el RestTimer, encabezado de grupo posible arriba
  de la card, el cronómetro vive en la fila.

### Superseries y circuitos (`design/S8`, `SS1`–`SS4`; se suma a lo de arriba, que no cambia)

- **Grupo** = 2 a 6 ejercicios hechos vuelta por vuelta (A1, A2, …, An y vuelve a A1). Con 2 se llama
  **SUPERSERIE**, con 3 o más **CIRCUITO**. Letras A, B, C por orden de los grupos; números por orden dentro del grupo.
  Vueltas = las series del que más tiene; el que tiene menos se saltea al final. Se pueden mezclar reps y tiempo.
- **Descansos:** entre miembros, "Entre ejercicios" (1:00 por defecto); al cerrar la vuelta y al terminar el grupo,
  "Entre vueltas" (3:00). 0:00 = el foco pasa directo. El descanso propio de cada ejercicio se ignora mientras está
  agrupado.
- **`GroupTable`** (la planilla, SS2 opción c; las vistas a, b y d quedan descartadas): arriba "SUPERSERIE A · VUELTA 2
  DE 3", nombre corto, chip de descansos y ⋯. Grilla con una primera columna de 92 pt (letra + nombre corto) y una
  columna por vuelta (V1…Vn), celdas de 44 pt radio 8: verde lo hecho hoy, borde naranja de 2 lo que toca, borde gris y
  `textDisabled` lo de la última vez (✓ lo confirma); leyenda abajo. Hasta 5 vueltas entran; con más, la grilla se
  desplaza en horizontal con la vuelta en curso a la vista. **Panel de carga** debajo: "AHORA · A1 · PRESS BANCA ·
  V2" y "ant.", inputs KG y REPS de 56 pt (o TIEMPO con ▶, S7) y ✓ de 56 pt. Tocar una celda hecha la abre en el panel.
- **Foco:** "siguiente" es el siguiente paso de `executionOrder`, no el siguiente ejercicio. El check, el avance y
  el colapso (S3, S6) siguen igual. Al terminar, **`GroupDoneRow`**: fila verde de 64 pt "SUPERSERIE A · 3 VUELTAS" con
  el mejor de cada miembro.
- **`RestTimer`:** "DESCANSO · ENTRE EJERCICIOS" o "DESCANSO · ENTRE VUELTAS" y una segunda línea "Sigue: A2 ·
  Sentadilla búlgara" (72 pt de alto). La notificación: "A la barra: Sentadilla búlgara · vuelta 2 de 3".
- **En el gym** (SS3): en el ⋯ de un ejercicio, "Agrupar con…" (`GroupWithSheet`: ejercicios no empezados del entreno,
  selección múltiple, o "Uno nuevo" con la QuickAddSheet; muestra los descansos). En el ⋯ del grupo, "Agregar al
  grupo" y "Sacar del grupo". También en el entreno libre. Un ejercicio con series hechas que se agrupa: esas series
  cuentan como sus primeras vueltas.

### Accesorios por serie y pista de deslizar (`design/S9`, `AC1`–`AC5`; se suma a lo de arriba, que no cambia)

Aprobado el 2 dic: **AC-1a · AC-2a · AC-3c · AC-4b · AC-5a**. S9 manda; de AC5 vale solo la variante (a) "Borde naranja".

- **Activación** (`AC1`): switch "Accesorios por serie" en Perfil, **apagado por defecto**. Apagado, los accesorios no se
  ven en ningún lado (ni en el historial) ni se registran en entrenos nuevos; los datos no se borran. Prendido, debajo:
  la lista con casilleros (`AccessoryPicker`, sin tope, contador "4 elegidos", a la derecha el tipo de ejercicio donde
  aparece de entrada) y "Crear accesorio" (`CreateAccessorySheet`: nombre de hasta 14 letras, sin repetidos).
  Catálogo: Straps, Cinturón, Muñequeras, Rodilleras, Coderas, Magnesio.
- **Qué muestra cada ejercicio** (AC-3c): hasta 3, por su `movementPattern`: straps y magnesio en tracciones;
  muñequeras y coderas en empujes de torso; rodilleras en empujes de pierna; cinturón en sentadilla y bisagra. Se
  cambian en "Accesorios" del ⋯ del ejercicio (`ExerciseAccessorySheet`, en Entrenando y Armar día, "2 de 3").
- **En la serie** (`AC2`): `AccessoryStrip` solo en la serie en foco, debajo de los números, con 40 pt a la izquierda
  (alineada con ANTERIOR); la fila pasa de 56 a ~98 pt. `AccessoryChip` de 34 pt, radio 17, Barlow 700 13,5 pt,
  `hitSlop` a 44: apagado borde 1,5 `borderStrong` y texto `textSecondary`; **prendido borde y texto naranja con "✓ "**
  (AC-2a). Toque: escala 0,9 → 1,06 → 1 en 200 ms y `selectionAsync`. Series hechas y pendientes: `AccessoryMark`
  ("STRAPS · CINTURÓN", 9,5 pt mayúsculas, contorno 1 px `textDisabled`) debajo de ANTERIOR. También en el panel de
  carga de `GroupTable` y debajo de la `TimeSetRow`.
- **Arrastre** (AC-1a, S9 §2): tocar un chip cambia esa serie y las **pendientes** que siguen del mismo ejercicio; las
  hechas no. Al arrancar, cada serie toma lo de la misma serie de la última vez (las de más repiten la última); si
  nunca lo hiciste, arrancan prendidos. "+ Serie" copia los de la anterior. En un grupo, cada miembro arrastra lo suyo.
- **Resultados** (`AC3`): en el Resumen, la mejor serie lleva la marca ("STRAPS") si usó alguno; en el detalle del
  entreno, cada serie muestra los suyos. **Récords por combinación** (AC-4b): PR si supera la mejor serie hecha con los
  mismos accesorios; el récord absoluto no cambia. En Progreso, un segmentado "Todas · Con X · Sin X" por accesorio,
  solo si el ejercicio tiene series con y sin.
- **Pista de deslizar** (`AC4`, AC-5a, no depende del switch): `SwipeHint` (ícono de 20 pt, texto 12,5 pt
  `textSecondary`, ✕ de 14 pt) debajo de las series del ejercicio en curso ("Deslizá una serie a la izquierda para
  quitarla") y al lado de "Últimos entrenamientos" en Hoy ("Deslizá para eliminar"). `SwipeTease`: una sola vez,
  1,2 s después de la primera entrada a Entrenando, la primera serie pendiente se corre −36 pt (300 ms, easeOut) y
  vuelve con `springSoft`, mostrando el rojo. Cada pista se va para siempre con el primer deslizamiento real o la ✕
  (`Settings.hintsSeen`). Con Reduce Motion: solo el texto.

### Notas por ejercicio: la fija y la de hoy (`design/S10`, `N1`–`N4`; se suma a lo de arriba, que no cambia)

Aprobado el 5 dic: **N-1a · N-2a · N-3a · N-4a · N-5a**. S10 manda. Quedan 3 notas, cada una con su ícono: **fija** (pin,
una por ejercicio, `Exercise.notes`), **de hoy** (globo, una por ejercicio en cada entreno, `WorkoutExercise.note`) y
**del entreno** (la general del Resumen, S6, sin cambios). La nota de Armar día desaparece y su texto pasó a la fija.

- **`PinnedNote`**: línea de 40 pt en `raised`, radio 10, entre el subtítulo de la card y el encabezado de las series;
  pin de 16 pt, Barlow 700 15 pt en una línea y un lápiz de 15 pt. Vacía: borde punteado y "Nota fija: asiento, agarre,
  polea…". Tocarla abre `NoteComposer`. También en Armar día, Progreso y el detalle del ejercicio.
- **`LastTimeNote`**: debajo de la fija, solo si la última sesión de ese ejercicio tiene nota de hoy: reloj, "LA ÚLTIMA
  VEZ" 10,5 pt y el texto en itálica 13 pt, una línea.
- **`CardFooter`**: "+ Serie" y "Nota de hoy" mitad y mitad, con borde punteado; con nota, el segundo se rellena en
  `raised` y muestra el texto en itálica. La card colapsada (`ExerciseDoneRow`) suma la nota de hoy si hay.
- **`NoteComposer`**: una hoja para las dos notas, siempre arriba del teclado (misma estrategia de teclado que
  Entrenando); encabezado con tipo, ejercicio y el descanso que sigue corriendo; campo multilínea (3 líneas visibles,
  280 caracteres) con foco; "Borrar" y "Listo". Atajos arriba del teclado: fija "Asiento", "Agarre", "Polea", "Barra",
  "Respaldo" (escriben "Asiento: "…); de hoy "Pesada", "Liviana", "Molestia", "Buena técnica". Tocar fuera o deslizar
  hacia abajo guarda. Con la hoja abierta, la barra de descanso se oculta; el descanso y su aviso siguen.
- **`GroupTable`**: en el panel, debajo de "AHORA · …", la fija del que toca y un botón "Hoy" de 32 pt.
- **Después** (`N3`): Resumen con la nota de hoy debajo de cada ejercicio y la general al final; detalle del entreno;
  historial de Progreso con la nota de cada sesión; detalle del ejercicio con la fija.

## 4.3 Resumen post-entreno

- Duración, series completadas, volumen total y cantidad de ejercicios.
- Lista de ejercicios con su mejor serie.
- PRs nuevos destacados (peso máximo o e1RM), si hay.
- Campo de notas y botón **"Guardar y volver"**, que lleva a Hoy.
- **Libre** (2E): el nombre automático ("Libre · Piernas") se puede editar.
- **"Actualizar <día>"** (3E, variante B): si un entreno con rutina cambió de estructura (series, ejercicios
  agregados o quitados, orden), una card lista los cambios y ofrece "Actualizar <día>" (secundario) y "Dejar la rutina
  como está" (ghost). Sin modal; si no se elige, la rutina no cambia. Si la rutina se editó mientras entrenabas: "La
  rutina cambió mientras entrenabas. Editala en Rutinas".
- **Eliminar** el entreno (con el mismo diálogo de récords y "Deshacer").
- **En series por tiempo** (S7 §3): si hubo series por tiempo, el Resumen suma su duración total (m:ss) y el récord
  de tiempo aparece con los demás. El volumen solo suma las series de reps.
- **Grupos** (S8): en "Mejor serie por ejercicio", los miembros quedan juntos bajo "SUPERSERIE A · 3 VUELTAS" con sus
  letras. La card "Actualizar <día>" suma "+ Superserie: Press banca + Búlgaras, 1:00 · 3:00", "− Superserie A
  desarmada" y "Superserie A: descansos 1:00 → 0:30". Los récords siguen siendo por ejercicio; Progreso no cambia.

## 4.4 Mis rutinas (tab Rutinas)

- Lista de rutinas con su nombre, cantidad de días y un indicador de activa.
- Al tocar una se abre Armar rutina.
- Botón **"Nueva rutina"**.
- Menú por rutina: marcar como activa, duplicar, archivar y eliminar (con confirmación).

## 4.5 Armar rutina

- Nombre editable con **`EditableTitle`** (`design/P06b`, `P06c`): se ve como un campo (caja, label "NOMBRE DE
  LA RUTINA", lápiz); al tocarlo pasa a edición (borde accent de 2 px, botón **"Listo"**). Se guarda **una sola
  vez** al terminar de editar (Listo, "done" del teclado o salir del campo). `trim()`, máximo 40 caracteres;
  si queda vacío se restaura el nombre anterior y se avisa abajo, sin diálogo ("El nombre no puede quedar
  vacío. Dejamos «…»."). Ayuda debajo: "Tocá el nombre para cambiarlo".
- Lista de días. Se reordenan con botones ↑/↓ (sin librerías de drag & drop), se agregan y se eliminan.
- "Agregar día" abre el día nuevo con el título enfocado y el texto seleccionado.
- Al tocar un día se abre Armar día.
- Toggle **"Rutina activa"**.

## 4.6 Armar día

- Nombre del día con el mismo `EditableTitle` (label "DÍA N · NOMBRE", placeholder "Nombre del día", ayuda
  "Ej.: Piernas A, Torso B, Empuje" mientras está vacío).
- Lista de ejercicios planificados **cerrada** (`design/P07b`, `PlannedExerciseRow`): número, nombre, resumen
  ("4 × 8-10", o "5 · 3 · 1 · AMRAP" + tag POR SERIE), descanso (m:ss o "Sin descanso") y la nota. Solo ↑/↓
  apilados en la fila; **no hay inputs ni tacho en la fila**.
- **Se edita en una hoja** (`design/P07c`, `P07c2`), no en la fila: tocar la fila abre la hoja (en iOS, una
  page sheet nativa: `presentation: 'modal'`) con:
  - Series con `Stepper` grande arriba, en los dos modos (mantener apretado repite). En "Igual en todas", el
    "N ×" al lado de las reps lleva a ese stepper. En "Por serie", debajo de la última fila, "Quitar serie"
    (saca la última) y "Agregar serie" (copia la última).
  - `RepsModeToggle`: **"Igual en todas"** / **"Por serie"**. En "Por serie", una `PlannedSetRow` por serie
    con stepper chico de reps (también editable como texto) y la celda CARGA punteada, reservada y sin
    función.
  - Reps: **presets primero** (5 · 6-8 · 8-10 · 10-12 · 12-15 · 15-20 · AMRAP), **teclado después** (solo si
    tocás el número), con barra propia sobre el teclado (`RepsKeyboardBar`): "AMRAP", "–" y "Siguiente". Solo
    aparece con el foco en un campo de reps; sin la barra, el campo usa el teclado con puntuación. Al salir del campo se
    normaliza (trim, mayúsculas, "8 - 10" → "8-10"); si queda vacío vuelve al valor anterior. Reps sigue
    siendo texto: acepta "8-10" y "AMRAP".
  - Descanso con **`RestPicker`** (`design/P07d`): **presets + ±15 s, sin rueda**. Rango 0 a 600 s en pasos de
    15; "Sin descanso" se guarda como 0.
  - Notas (opcional).
  - **"Quitar del día"** va dentro de la hoja.
  - Cada cambio se persiste al instante.
- Botón **"Agregar ejercicio"**, que abre Elegir ejercicio.
- **Ejercicios por tiempo** (`design/G2`, S7 §2): en la hoja, en lugar de las reps, `DurationPicker` como el
  `RestPicker`: lectura m:ss de 76 pt entre −5 s y +5 s (mantener apretado repite), presets 0:20 · 0:30 · 0:45 ·
  1:00 · 1:30 · 2:00, rango 5–600 s; "Igual en todas" y "Por serie". El resumen de la fila dice "3 × 0:45".
- **Agrupar** (S8 SS-4a, `design/SS1`): botón "Agrupar" en el header → checkboxes en las filas y barra abajo
  "Agrupar (n)" (se habilita con 2 o más, tope 6) y "Cancelar". **`PlannedGroupBox`**: marco con borde 1,5
  `borderStrong` radio 16; arriba ícono de enlace, "SUPERSERIE A", chip de descansos ("1:00 · 3:00", abre la
  **`GroupSheet`**), ⋯ (Agregar al grupo · Desagrupar) y ↑/↓ del bloque; las filas de adentro llevan A1/A2
  (`GroupBadge`) y no muestran descanso propio. **`GroupSheet`**: dos `RestPicker` ("Entre ejercicios" con presets
  0:00 · 0:30 · 1:00 · 1:30; "Entre vueltas" con 1:30 · 2:00 · 3:00 · 4:00) y "Desagrupar" abajo en `danger` con
  "Deshacer". ↑/↓ sobre el grupo mueve el bloque; adentro cambia A1/A2. **Sin arrastrar** (sin librerías).

## 4.7 Elegir ejercicio

- Buscador, chips de filtro por grupo muscular y lista.
- Selección múltiple con el botón **"Agregar (N)"**.
- **Crear ejercicio progresivo** (`design/P08b`, `CreateExerciseScreen`, pantalla modal): nombre + grupo
  muscular y ya se puede guardar (botón Guardar fijo abajo, deshabilitado hasta que sea válido). El resto
  (grupos secundarios, equipo, notas) va dentro de **"Más detalles"**, cerrado por defecto. Los campos
  marcados "(propuesta)" en el diseño (unilateral) **no se implementan** todavía. El **tipo de registro** sí
  (S7, `TrackingTypeControl`): "Repeticiones" / "Tiempo", y con "Tiempo" el switch "Suma peso". Cambiar el tipo
  de un ejercicio con historial abre el diálogo de conversión ("Tus 12 series de Plancha guardaron reps. ¿Las
  tomamos como segundos?"); si se cancela, no cambia.
- Al guardar, el ejercicio nuevo queda **preseleccionado y resaltado** en la lista, y aparece un toast con la
  acción **"Editar"** (`design/P08c`).
- Ejercicios propios (`design/P08c`): tag **"PROPIO"**, menú ⋯ (Editar / Eliminar) y chip de filtro
  **"Propios"**. Editar usa la misma pantalla de crear. Eliminar uno que ya se usó lo **archiva** (deja de
  aparecer) en vez de borrarlo.
- El catálogo inicial viene del seed del back: unos 60 ejercicios comunes en español.

## 4.8 Progreso

- Selector de ejercicio y un gráfico del mejor peso y del e1RM por sesión a lo largo del tiempo (con
  `react-native-svg`, simple).
- Historial de sesiones de ese ejercicio.
- **Ejercicio por tiempo** (G2): una sola línea, el mejor tiempo de cada sesión ("MEJOR TIEMPO 0:52", "ANTES
  0:50", PR); sin e1RM. Con peso, la lectura dice "10 kg · 0:40".
- **(propuesta)** Resumen general: entrenamientos por semana y volumen semanal.
- Estados vacíos claros.

## 4.9 Perfil

- Unidad (kg/lb). Internamente se guarda todo en kg.
- Aviso visible: **"Tus datos se guardan solo en este teléfono. Si borrás la app, se pierden. Exportalos
  seguido."**
- Botón **"Exportar datos"**: genera un JSON y abre el share sheet (`expo-file-system` + `expo-sharing`).
- **(propuesta)** "Importar datos" desde un JSON.
- Debajo del botón de importar: "Se exporta kalk-backup-AAAA-MM-DD.json".
- Bloque **"Acerca de Kalk"** (`design/L4`, propuesta aprobada): solo el ícono a color de 80 pt (sin wordmark),
  "Tu planilla de fuerza, sin papel. / Tus datos quedan en este teléfono." y "Kalk 1.0.0 (12)" en una línea
  (`expo-application` en un build; en Expo Go, la versión de `app.json` sin número de build).

## 4.10 Cuenta (`design/S11`, `A1`–`A10`; V2 etapa 2)

Aprobado el 6 dic: **C-1a · C-2a · C-3a**. **S11 manda** en tamaños, textos, estados y nombres de componentes
(`AuthScreen`, `AuthButton`, `EmailField`, `KeyboardDock`, `CodeInput`, `ResendTimer`, `MigrationProgress`,
`SyncIndicator`, `GuestAllowance`, `AccountGate`, `AccountScreen`, `SignOut`, `DeleteAccount`, `PrivacyScreen`).
Implementar también las variantes de **Android** (botón atrás, «Pegar» el código, teclado y avisos).

Lo que manda por encima de las artboards (decisiones del dueño, en `DECISIONS.md`):

- **Exportar e importar se quedan** en Perfil, donde están hoy, detrás de `MOSTRAR_RESPALDO_ARCHIVO = true` (se apaga
  al terminar la beta). En Cuenta (A6) no aparecen, como en S11.
- **Ingresar con Apple:** el botón existe detrás del flag `appleSignIn`, **apagado**; apagado, A1 y A2 quedan como la
  variante «hoy» (sin Apple). A8 y Apple van con la app propia, no en esta etapa.
- **Todo en Expo Go**, nada nativo nuevo.
- **Modo prueba:** si `/auth/code` responde `testMode` + `code` (solo el entorno de pruebas), A3 muestra el código con
  una marca «Modo prueba». En producción el servidor nunca lo manda.
- **Teclado:** la estrategia de Entrenando (`useKeyboardHeight`); `KeyboardDock` deja campo y botón 12 pt arriba del
  teclado, nunca tapados.
- Toda serie escrita usa `formatSet`. Nunca aparece nada de cuenta ni sincronización durante un entreno.

**Recorrido** (S11 §2): A1 en la primera apertura sin sesión → A2 email → A3 código → A4 si hay algo que subir o bajar
(nunca bloquea: «Ir a Hoy» deja la sincronización corriendo) → Hoy. Un solo camino para crear la cuenta o entrar.
Sin señal en A2/A3: los textos de S11 §4 y «Entrenar sin cuenta · te quedan N».

**Margen** (A7, C-2a): cuentan los entrenos **empezados** sin sesión desde la V2. Línea en Hoy y recuadro en el
Resumen. Al querer empezar el cuarto con señal: `AccountGate` («Ahora no» vuelve a Hoy). Sin señal: arranca igual con
un aviso de 4 s y queda `pendingAccountGate`; la próxima apertura con señal muestra «Volvió la señal».

**Datos** (A4, C-3a): progreso real en entrenos («N de M»), cortes y app cerrada siguen desde donde quedaron; si se
juntaron los dos, «Juntamos los dos: A entrenos de este teléfono y B de tu cuenta». Los entrenos **solo en la cuenta**
llevan la nube en el historial y en Progreso; al abrir uno con señal se baja, sin señal se ve su resumen con un aviso.

**Cuenta** (A5, A6): `SyncIndicator` en Hoy arriba a la derecha solo si hay pendientes o error (C-1a); el estado
completo en Perfil → Cuenta. Cerrar sesión vacía el teléfono (con pendientes: «Quedan N cambios sin subir», «Esperar» /
«Cerrar sesión igual»). Borrar cuenta: escribir BORRAR, botón rojo, «Cuenta borrada» y vuelve a A1.

## 4.11 Profe y alumno (`design/S12`, `P1`–`P11`; V3 etapa 2)

Aprobado el 11 dic: **P-1a · P-2a (24 horas) · P-3a · P-4a · P-5a**. **S12 manda** en tamaños, textos, estados y nombres
de componentes (`TabBar` de 5, `ProfeIntroSheet`, `InviteScreen`, `InviteList`, `StatusPill`, `AcceptInvite`,
`CodeEntry`, `StudentList`, `WeekSummary`, `WeekDots`, `StudentProfile`, `ProgramCard`, `WorkoutDiff`,
`CommentComposer`, `AssignSheet`, `AssignReview`, `CoachBadge`, `NewProgramCard`, `CoachComment`, `MyCoaches`).
Implementar también las variantes de **Android**. **No va en esta etapa:** P10 (avisos), links que abren la app y
Perfil → Avisos.

Lo que manda por encima de las artboards (decisiones del dueño, en `DECISIONS.md`):

- **«Soy profe»** (Perfil) suma la pestaña «Alumnos» y «Asignar a alumnos» en Rutinas. Quien no es profe no ve nada de
  esto. Se apaga solo sin alumnos ni invitaciones pendientes.
- **Invitación:** código `KLK-4829` y link `kalk.com.ar/i/KLK4829` (dominio de la configuración, nunca escrito a mano),
  un uso, vencen a las 24 horas. Se acepta con o sin cuenta (sin cuenta pasa por A1→A3 sin el margen y vuelve a P3),
  con otro profe, o escribiendo el código (Perfil → «Tengo un código»). Consentimiento explícito en P3.
- **El profe ve todo, solo para mirar**, y edita solo lo que asignó. Entrenos con otra rutina: «Fuera del programa».
- **Del lado del alumno:** el programa del profe se ve «De Lucía», sin edición, con «Duplicar como rutina mía». En el
  entreno puede cambiar todo; el profe ve lo que cambió.
- **Solo comentarios**, sin chat.
- **La vista del profe necesita señal:** sin señal lo dice claro y nunca muestra datos viejos como actuales (caché solo
  en memoria, V3-PLAN §7).
- Sin precios. Todo en Expo Go. **Teclado:** la estrategia de siempre; el composer y el campo del código nunca quedan
  tapados. Toda serie escrita usa `formatSet`.

**PRs:** `feat/profe-vinculo` (Soy profe, Alumnos, invitar, aceptar, Mis profes) → `feat/profe-asignar` →
`feat/profe-seguimiento` → `feat/profe-comentarios` → `feat/profe-cortar`.

## 4.12 Panel web para profes (`design/S13`, `W1`–`W6`; V3 etapa 3)

La misma app de Expo exportada para web en `app.kalk.com.ar` (dominio desde la configuración), solo para profes, siempre
con señal. `S13` manda en tamaños, textos, estados y nombres de componentes; reglas de S12 (el profe ve todo del alumno
solo para mirar y edita solo lo que asignó; solo comentarios; sin cobro).

- **Anchos:** ≥ 1280 (diseño a 1440): barra lateral de 248 (`WebShell`), ficha en tres columnas, armador con 4 días.
  1024–1279: barra de íconos (72), ficha en dos columnas con pestañas, armador con 3 días y scroll. < 1024: la pantalla
  de W5 «Tu Kalk está en el teléfono» con el texto del profe. El teléfono no cambia: lo del panel va detrás de un chequeo
  de plataforma web + ancho.
- **W-1a · Alumno en el panel:** «Tu Kalk está en el teléfono», QR a la app (`kalk.com.ar` hasta que haya tiendas; la
  URL sale de la configuración) y «Soy profe: quiero invitar alumnos».
- **W-2a · Armador:** la misma rutina fija que la app (una sola `RoutineWeek`; semanas: V4) con extras de compu: días en
  columnas, teclado, copiar/pegar ejercicios y días, duplicar día y rutina, ajuste por alumno en tabla.
- **W-3a · Navegación:** barra lateral fija con Alumnos, Programas e Invitaciones (íconos en tablet). Rutas
  `/alumnos`, `/alumnos/:id`, `/programas`, `/programas/:id`, `/invitaciones`.
- **W-4a · Editar:** series, reps y kg en la celda, con Tab / Shift+Tab y Enter; descanso, por tiempo, nota fija y grupos
  en un panel lateral de 360.
- **Entrar (W1):** el login por código de A2/A3, sin el margen de 3 entrenos ni A4; pegar reparte el código.
- **Sin conexión (W5):** `OfflineBanner` arriba, asignar/comentar/guardar apagados; `SessionExpired` vuelve al mismo
  lugar sin perder lo editado.

## Carga de la app

- Mientras cargan las fuentes y SQLite: `BrandSplash`, réplica exacta del splash nativo (fondo `brand.ink`, la K de
  120 × 120 centrada). Oculta el splash nativo en su primer layout. Si tarda más de 1,5 s, "Preparando tus
  datos…". Al terminar, la K escala a 0,9 y se desvanece (200 ms) y la app entra con fundido subiendo 8 pt
  (280 ms, 80 ms después). Con Reduce Motion, solo fundido de 150 ms. Si falla, el error va sobre el mismo fondo.
- **Aviso de fin de descanso** (4C): fila con título, explicación y switch. Si iOS tiene el permiso negado, en lugar
  del switch va "Abrir Ajustes".

## Rutas sugeridas (expo-router, `apps/mobile/src/app/`)

| Ruta                     | Pantalla                                 |
| ------------------------ | ---------------------------------------- |
| `(tabs)/index`           | Hoy                                      |
| `(tabs)/rutinas`         | Mis rutinas                              |
| `(tabs)/progreso`        | Progreso                                 |
| `(tabs)/perfil`          | Perfil                                   |
| `rutina/[routineId]`     | Armar rutina                             |
| `rutina/dia/[dayId]`     | Armar día                                |
| `elegir-ejercicio`       | Elegir ejercicio (modal; param `dayId`)  |
| `elegir-dia`             | Elegir otro día (modal)                  |
| `entrenando/[workoutId]` | Entrenando (pantalla completa, sin tabs) |
| `resumen/[workoutId]`    | Resumen                                  |
