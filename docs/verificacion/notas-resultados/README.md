# Notas en los resultados (`feat/notas-resultados`)

La nota de hoy de cada ejercicio (`WorkoutExercise.note`) se ve después del entreno, como en `design/N3-Donde-se-ven`
(teléfonos 0, 1 y 2 de `compare.cjs list`), y la nota fija (`Exercise.notes`) arriba del ejercicio en Progreso. Capturas:
vista web a 393 × 852 (insets de iPhone), con datos sembrados: Jalón al pecho (nota de 4 líneas, nota fija), Plancha
(por tiempo, nota con emoji), una superserie Press banca + Remo con barra (nota en el primero) y un ejercicio sin nota.

| Imagen                                       | Qué muestra                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------------- |
| `01-resumen-tabla.png`                       | N3 (1) y app: nota bajo la mejor serie (globo 13 pt, cursiva 13 pt `textBody`)     |
| `02-detalle-series.png`                      | N3 (2) y app: sección "SERIES", nota en caja `raised` (globo 15 pt, cursiva 14 pt) |
| `03-progreso-historial.png`                  | N3 (3) y app: cada sesión con su nota debajo (nota larga de 3 líneas, sin nota)    |
| `04-progreso-nota-fija.png`                  | N3 (3) y app: `PinnedNote` bajo el nombre del ejercicio                            |
| `05-detalle-nota-con-emoji-y-superserie.png` | Detalle: nota con emoji (Plancha) y nota de un miembro de la superserie            |
| `06-progreso-tiempo.png`                     | Ejercicio por tiempo: "0:48" con su nota, sesión sin nota                          |
| `07-resumen-arriba.png`                      | Resumen sin cambios arriba (la nota general "NOTAS" sigue al final)                |

## Diferencias

Errores (corregidos):

1. La cursiva: Barlow no tenía la variante itálica cargada; se agrega `Barlow_400Regular_Italic` (`_layout.tsx`).
2. Una fila del historial de Progreso medía 60 pt fijos: con nota crece (la fila de datos conserva sus 60 pt).
3. La sección "SERIES" del Resumen solo existía con accesorios: ahora también aparece si algún ejercicio tiene nota.

Diferencias justificadas (en `docs/DECISIONS.md`):

- Las artboards escriben "47,5 × 12" sin unidad; la app usa "47,5 kg × 12" (PR #80, pedido del dueño).
- Con PR, el detalle de la sesión en el historial ("Libre · Espalda y Core · 3 s…") se corta antes que en N3 porque
  "47,5 kg × 12" ocupa más que "47,5 × 12".
- N3 no dibuja la superserie en el detalle: las series van por ejercicio, como en N3.
- La app no tiene pantalla de detalle de un ejercicio (solo el formulario de editar): la nota fija se ve en Progreso y
  en la tarjeta de Entrenando.

Tests: `src/test/resultNotes.test.tsx` (nota en la tabla y el detalle del Resumen, sin nota, nota fija en Progreso y su
guardado con `setNotes`, ejercicio por tiempo, entreno borrado) y `noBareSets` sobre cada pantalla.
