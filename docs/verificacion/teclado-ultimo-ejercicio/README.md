# Teclado en el último ejercicio (`fix/teclado-ultimo-ejercicio`)

Artboard: `design/P03b-Entrenando.dc.html` (la fila con foco; el diseño no dibuja el teclado ni su barra). App: vista web a
393 × 852 con insets de iPhone y teclado simulado (`?kb=291`, solo web: `lib/devKeyboard.web.ts`; en nativo no existe).
Izquierda: diseño. Derecha: app.

| Imagen                             | Caso                                                             |
| ---------------------------------- | ---------------------------------------------------------------- |
| `01-libre-1-ejercicio-teclado.png` | Entreno libre, 1 ejercicio, KG de la serie 1 con teclado + barra |

La web no abre un teclado real ni puede darle foco por programa a las filas siguientes con fiabilidad (Playwright no
logró enfocar la serie 4 / el ejercicio 4 de 4 con la barra), así que el caso "última serie del último ejercicio" se
verifica con jest (`src/test/keyboardLast.test.tsx`: 1, 2 y 4 ejercicios, con y sin barra de descanso, alto de teclado
mockeado) y en el iPhone (lista abajo).

## Diferencias

- Contenido (rutina "Piernas A" vs. entreno libre, números, "ANTERIOR" vacío): datos distintos, no de UI.
- La barra "Listo / Siguiente" y el bloque gris del teclado no están en P03b: son de S7 §2 y el teclado de iOS; sin error.
- El campo con foco queda arriba de la barra con 12 pt de aire (`FIELD_GAP`); sin textos cortados ni solapamientos.

## Mirar en el iPhone (teclado real)

1. Último ejercicio ("EJERCICIO 4 DE 4") y entreno libre con 1 ejercicio: tocar KG de la última serie; la fila queda arriba de "Listo / Siguiente".
2. Lo mismo con la barra de descanso visible (completar una serie y tocar KG de la siguiente).
3. "Siguiente" desde la última serie de un ejercicio hasta la primera del siguiente: el campo sigue a la vista.
4. Panel de carga de un grupo (superserie): tocar KG / REPS con el teclado abierto.
5. Ejercicio por tiempo (TIEMPO) en el último ejercicio.
6. Cerrar el teclado ("Listo" y arrastrar la lista): el espacio de abajo vuelve a lo de siempre, sin saltos.
