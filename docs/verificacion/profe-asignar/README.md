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
| P6 · ajustar para uno            | no está en este PR (ver diferencias)                                |

## Diferencias

Errores arreglados: la búsqueda tenía rótulo y marcador a la vez (ahora solo el marcador con lupa); los casilleros iban
a la derecha (ahora a la izquierda, como el diseño).

Justificadas (en `docs/DECISIONS.md`):

1. **Tarjeta de rutina** de P7: se mantiene `RoutineCard` (P05) con la insignia del profe encima; el diseño dibuja una
   tarjeta más simple con «Activa» verde y «Semana 3 de 6». Sin semanas en el modelo local, no hay «Semana x de y».
2. **«Hoy: Fuerza 4 días»** bajo cada alumno: la API no dice qué tiene activo el alumno. Se muestra el último programa que
   este profe le asignó («Programa: …») o «Sin programa».
3. **«Ajustar»** por alumno (editor de Armar día con punto naranja) no entra en este PR: cada alumno recibe el programa
   tal cual. El resumen dice «Igual al programa» y avisa «Ya tenía este programa» si es una reasignación. Los chips de
   semana S1…Sn solo aparecen con más de una semana (una rutina local tiene una).
4. **Entrada «Asignar a alumnos»**: en el ⋯ de cada rutina (pedido del dueño), sin la sección «Asignado a».
5. **Hoja modal en la vista web**: no simula el margen del modal nativo (la cabecera queda bajo la barra de estado). Va a
   «mirar en el iPhone».
6. **Card «Programa nuevo»**: el diseño tiene «PROGRAMA NUEVO DE LUCÍA» en una línea, «fase 2» y «Empieza el lunes 14». Acá:
   insignia con el nombre completo, «Programa nuevo», y «N días · Reemplaza a «X»» cuando hay uno activo. La fecha de inicio no
   viaja al teléfono.
7. **Entrenando**: «Lucía: 3 × 5 · 100 kg» es un texto de plan (series × reps), no una serie hecha: no usa `formatSet`; el
   peso va con la unidad del usuario.
