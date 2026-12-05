# Teclado en el último ejercicio (`fix/teclado-ultimo-ejercicio`)

Artboard: `design/P03b-Entrenando.dc.html` (la fila con foco; el diseño no dibuja el teclado ni su barra). App: vista web a
393 × 852 con insets de iPhone y teclado simulado (`?kb=291`, solo web: `lib/devKeyboard.web.ts`; en nativo no existe).
La lógica de padding y scroll corre igual en la web cuando hay `?kb=`. Izquierda: diseño. Derecha: app.

| Imagen                                  | Caso                                                              |
| --------------------------------------- | ----------------------------------------------------------------- |
| `01-libre-1-ejercicio-ultima-serie.png` | Entreno libre, 1 ejercicio, KG de la serie 3 (última) con teclado |
| `02-ejercicio-4-de-4-ultima-serie.png`  | "EJERCICIO 4 DE 4", KG de su última serie, teclado + barra        |
| `03-siguiente-al-ejercicio-4.png`       | "Siguiente" desde el ejercicio 3 hasta el KG del primer set del 4 |

Sin barra de descanso en las tres. Con barra de descanso: la web no completó la serie por clic de Playwright, así que ese
caso queda cubierto por jest (`src/test/keyboardLast.test.tsx`: 1, 2 y 4 ejercicios, con y sin barra, padding = teclado +
barra + 140) y por el iPhone (lista abajo).

## Diferencias

- Contenido (rutina "Piernas A" vs. entreno libre, números, "ANTERIOR" vacío): datos distintos, no de UI.
- La barra "Listo / Siguiente" y el bloque gris del teclado no están en P03b: son de S7 §2 y del teclado de iOS.
- En la web, `keyboardDismissMode` es `none` con `?kb=` (el scroll del navegador cerraba el campo); en iOS sigue `on-drag`.
- El campo con foco queda arriba de la barra con 12 pt de aire (`FIELD_GAP`); sin textos cortados ni solapamientos.

## Mirar en el iPhone (teclado real)

1. Último ejercicio ("EJERCICIO 4 DE 4") y entreno libre con 1 ejercicio: tocar KG de la última serie; la fila queda arriba de "Listo / Siguiente".
2. Lo mismo con la barra de descanso visible (completar una serie y tocar KG de la siguiente).
3. "Siguiente" desde la última serie de un ejercicio hasta la primera del siguiente: el campo sigue a la vista.
4. Panel de carga de un grupo (superserie): tocar KG / REPS con el teclado abierto.
5. Ejercicio por tiempo (TIEMPO) en el último ejercicio.
6. Cerrar el teclado ("Listo" y arrastrar la lista): el espacio de abajo vuelve a lo de siempre, sin saltos.
