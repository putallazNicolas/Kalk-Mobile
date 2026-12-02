# Accesorios en Entrenando (AC2, tratamiento a "borde naranja")

Artboards de `design/AC2-En-la-serie.dc.html` contra la vista web a 393 × 852, con datos parecidos (rutina
cargada solo para la captura: switch prendido, Straps, Cinturón, Muñequeras, Magnesio y Rodilleras tildados).

| Imagen                 | Artboard            | Caso                                                      |
| ---------------------- | ------------------- | --------------------------------------------------------- |
| `0-sin-accesorios.png` | 0 · apagado         | ejercicio sin accesorios: sin tira, misma altura de fila  |
| `1-accesorio.png`      | 1 · straps          | Sentadilla: un chip (Cinturón) y marcas en las pendientes |
| `3-accesorios.png`     | 3 · tres            | serie 1 hecha con los 3, Muñequeras apagada desde la 2    |
| `nombre-largo.png`     | 3 · tres            | "Extensión de tríceps sobre la cabeza"                    |
| `serie-por-tiempo.png` | 4 · por tiempo      | Plancha, tira debajo de la TimeSetRow en foco             |
| `superserie.png`       | 6 · panel de carga  | tira dentro del panel de GroupTable                       |
| `hoja-accesorios.png`  | 5 · ⋯ del ejercicio | ExerciseAccessorySheet, "3 de 3"                          |

## Diferencias

| Diferencia                                                                                                | Veredicto                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Datos de ejemplo (sin historial: ANTERIOR "—", sin PR, sin "Siguiente")                                   | Justificada: contenido de prueba.                                                                                                                                                                                     |
| Marca "STRAPS · CINTURÓN" cortada en "STRAPS · CINTU…"                                                    | Justificada (DECISIONS): ya usa todo el ancho hasta el borde del cuadro KG (101 pt) pero mide 110 pt; en la artboard (medida en el HTML) también mide 110 pt y se mete 7 pt en el cuadro KG, cosa que la app no hace. |
| Chip apagado con texto `textSecondary` (la artboard usa `textTertiary`)                                   | Justificada (DECISIONS): S9 y SCREENS piden `textSecondary`.                                                                                                                                                          |
| Hoja: "de entrada" solo en Cinturón (la artboard también marca Straps en un peso muerto rumano)           | Justificada (DECISIONS): los datos (S9 §4) ponen straps en tracciones y el cinturón en bisagra.                                                                                                                       |
| Hoja: con 3 tildados, los demás quedan atenuados y no se pueden tildar                                    | Justificada: tope de 3 (AC-3c); la artboard muestra 2 de 3.                                                                                                                                                           |
| Panel de carga de la superserie sin borde naranja                                                         | Error, arreglado en la ronda 1: borde `accent` de 1,5 pt; el padding baja 0,5 pt, así el contenido no se mueve.                                                                                                       |
| Fila en foco, chip (34 pt, radio 17, borde 1,5, ✓ 13 pt), sangría de 40 pt, marca (9,5 pt, contorno 1 px) | Sin diferencias visibles.                                                                                                                                                                                             |

Errores arreglados: la marca de tres nombres se superponía con la columna KG (ahora `maxWidth: '100%'` y
ANTERIOR con `minWidth: 0`). Ronda 1: la marca suma el espacio entre ANTERIOR y KG (llega al borde del cuadro KG) y
el panel de carga lleva su borde naranja. Recapturadas: `3-accesorios`, `nombre-largo`, `serie-por-tiempo`, `superserie`.

## Mirar en el iPhone

- Tamaño real del chip (34 pt) y del área de toque de 44 pt.
- El pop del chip (0,9 → 1,06 → 1 en 200 ms) y el `selectionAsync`.
- Que la hoja "Accesorios" abra bien justo después de cerrar el ⋯ (dos modales seguidos en iOS).
