# Valores cargados en blanco, no en gris (`fix/kg-en-gris`)

Artboards `design/SS2-Entrenando.dc.html` (c) planilla · superserie (`compare.cjs list`, teléfono 6), `design/S1-Tokens`,
`S4-Notas-UX` y `S8-Notas-Superseries`. Izquierda: diseño. Derecha: app en la vista web a 393 × 852 (superserie de dos
ejercicios con la primera vuelta hecha y la segunda en curso).

| Imagen                      | Caso                                                    |
| --------------------------- | ------------------------------------------------------- |
| `grouptable-superserie.png` | GroupTable: celdas hechas «80kg×8» con la unidad blanca |

## Auditoría

| Tabla                                      | Valor cargado                                                  | Gris (sugerencia)                                                 | Estado                                             |
| ------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------- |
| Entrenando · fila de serie (`SetRow`)      | kg y reps en primario                                          | «anterior», placeholder                                           | ya estaba bien                                     |
| Entrenando · por tiempo (`TimeSetRow`)     | kg y tiempo en primario                                        | tiempo planificado sin tocar                                      | ya estaba bien                                     |
| GroupTable · celda hecha                   | cifras primario; **la unidad «kg» era gris terciario**         | celda pendiente (anterior)                                        | **corregido**: la unidad toma el color de la celda |
| GroupTable · celda pendiente               | —                                                              | cifras gris apagado y unidad más clara que ellas                  | **corregido**: todo del mismo gris                 |
| Resumen · «Mejor serie»                    | `formatSet` en primario; solo e1RM en gris (es una estimación) | —                                                                 | ya estaba bien                                     |
| Historial / Progreso (`HistoryList`)       | primario                                                       | solo las filas que están únicamente en la cuenta (A4/S11, diseño) | ya estaba bien                                     |
| Profe · entreno del alumno (`WorkoutDiff`) | serie hecha en primario                                        | serie sin hacer («—»)                                             | ya estaba bien                                     |

## Diferencias

Error corregido: en las celdas de GroupTable la unidad (`kg`) iba en gris terciario mientras las cifras iban en blanco
(hecha) o en gris apagado (pendiente): kg y reps del mismo estado no se veían iguales.

Justificada: la artboard dibuja las celdas sin unidad («80 × 8»); la unidad la agregó `fix: every done set written with its
unit` y se mantiene (ahora en el mismo color que las cifras).
