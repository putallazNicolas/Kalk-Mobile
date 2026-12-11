# Verificación contra el diseño · Asignar programas (PR `feat/profe-asignar`)

Artboards `design/P6-Asignar` y `design/P7-Programa-alumno`. Cada imagen: diseño a la izquierda, la app en la vista web
(393 × 852, insets de iPhone 59 / 34; `-android` con `?android=1`) a la derecha. Los datos salen de `?coachdemo=student`
o `?coachdemo=coach` (solo vista web, `src/lib/coach/preview.web.ts`: rutinas de Lucía y Martín, y 6 alumnos falsos).
Las artboards son de iPhone: las capturas Android se comparan contra la misma.

| Teléfono del diseño              | Imagen                                                              |
| -------------------------------- | ------------------------------------------------------------------- |
| P7 · Rutinas · de tus profes     | `p7-0-rutinas-iphone`, `p7-0-rutinas-android`                       |
| P7 · programa del profe          | `p7-1-programa-iphone`, `p7-1-programa-android`                     |
| P7 · ⋯ · querer cambiarlo        | `p7-2-menu-iphone`, `p7-2-menu-android`                             |
| P7 · Hoy · programa nuevo        | `p7-3-hoy-programa-nuevo-iphone`, `p7-3-hoy-programa-nuevo-android` |
| P7 · Entrenando                  | `p7-4-entrenando-iphone`, `p7-4-entrenando-android`                 |
| P6 · elegir alumnos              | `p6-1b-elegidos-iphone`, `p6-1b-elegidos-android`                   |
| P6 · ajustar y elegir semana     | `p6-2-revisar-iphone`, `p6-2-revisar-android`                       |
| P6 · armador «Asignar a alumnos» | sin imagen: la entrada es el ⋯ de la tarjeta (ver diferencias)      |
| P6 · ajustar para uno            | `p6-3-ajustar-dia-iphone`, `p6-3-ajustar-dia-android`               |

## Diferencias

Datos de las capturas: `?coachdemo=coach6` (programa de 6 semanas, 6 alumnos falsos; solo vista web).

Errores arreglados en la ronda 1: «Ajustar» por alumno (editor de Armar día sobre una copia en memoria, punto naranja,
«plan: …», resumen en naranja y un POST por programa distinto); «Elegir alumnos» como hoja con fondo atenuado y «Asignar»
como pantalla empujada (antes eran modales y la cabecera pisaba la barra de estado); semana de inicio S1…Sn desde las
semanas de la rutina; «Hoy: X» desde `GET /coach/students/:id/routines`; card «PROGRAMA NUEVO DE LUCÍA» con el avatar en
la misma línea y borde naranja de 1,5.

Justificadas (en `docs/DECISIONS.md`):

1. **Tarjeta de rutina** de P7: se mantiene `RoutineCard` (P05) con la insignia del profe encima; el diseño dibuja una
   tarjeta más simple con «Activa» verde y «Semana 3 de 6».
2. **Entrada «Asignar a alumnos»**: en el ⋯ de cada rutina (pedido del dueño), sin la sección «Asignado a»; por eso detrás
   de la hoja se ve la lista de Rutinas y no el armador.
3. **Atrás y «Listo»** de «Asignar» y «Ajustar para»: son el header nativo (flecha en la web, vidrio en iOS 26), no el
   círculo de 44 del diseño.
4. **Filas del editor «Ajustar para»**: son las tarjetas de siempre de Armar día (P07b), no la lista agrupada del
   diseño; el punto naranja y «plan: …» sí están. El peso del alumno se escribe en la hoja del ejercicio («Peso para
   Juan»), igual en todas las series.
5. **Aviso de reasignación**: la API tiene un solo `startWeek` por pedido, así que dice «empezando en la semana que
   elijas» y no «cada uno desde Ajustar».
6. **Card «Programa nuevo»**: sin «Empieza el lunes 14» (la fecha no viaja al teléfono): queda «Reemplaza a «X»».
7. **Entrenando**: «Lucía: 3 × 5 · 100 kg» es un texto de plan, no una serie hecha: no usa `formatSet`.
8. **Orden de los alumnos** y datos de ejemplo distintos a los del diseño (la lista va por nombre).
9. **Vista web**: no simula el gesto ni el margen del modal nativo; va a «mirar en el iPhone» de `docs/PROGRESS.md`.
