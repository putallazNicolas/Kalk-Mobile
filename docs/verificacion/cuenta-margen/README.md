# Verificación contra el diseño · Cuenta, margen de 3 entrenos

Artboard `design/A7-Margen`, los 7 teléfonos. Cada imagen: diseño a la izquierda, la app en la vista web (393 × 852) a la
derecha, una de iPhone (`-iphone`, con la barra de estado, la isla y las guías de safe area de `compare.cjs side`) y una
de Android (`-android`, `?android=1`, sin el overlay de iOS). Los estados son **reales**, sin simular el snapshot: la app
de la vista web, con el motor de sincronización de verdad, se llevó de 0 a 3 entrenos (cada uno empezado y terminado), el
cuarto con señal (abre el pedido), el cuarto sin señal (`navigator.onLine` apagado en la página) y la señal de vuelta con
la app reabierta.

| Teléfono del diseño             | iPhone                             | Android                             |
| ------------------------------- | ---------------------------------- | ----------------------------------- |
| 0 · Hoy, te quedan 2            | `A7-0-hoy-quedan-2-iphone.png`     | `A7-0-hoy-quedan-2-android.png`     |
| 1 · Hoy, te queda 1             | `A7-1-hoy-queda-1-iphone.png`      | `A7-1-hoy-queda-1-android.png`      |
| 2 · Resumen al terminar         | `A7-2-resumen-iphone.png`          | `A7-2-resumen-android.png`          |
| 3 · Al querer empezar el cuarto | `A7-3-cuarto-con-senal-iphone.png` | `A7-3-cuarto-con-senal-android.png` |
| 4 · Cuarto entreno sin señal    | `A7-4-cuarto-sin-senal-iphone.png` | `A7-4-cuarto-sin-senal-android.png` |
| 5 · Vuelve la señal             | `A7-5-vuelve-la-senal-iphone.png`  | `A7-5-vuelve-la-senal-android.png`  |
| 6 · Hoy, sin margen             | `A7-6-hoy-sin-margen-iphone.png`   | `A7-6-hoy-sin-margen-android.png`   |

Contenido extremo (solo app): `extremo-gate-6-entrenos-iphone` / `-android` (6 entrenos sin cuenta, 6 casillas, «Hiciste 6
entrenos…»; entran en 345 pt) y `extremo-resumen-cuarto-iphone` (recuadro del Resumen con la cuota usada). Nombres largos:
la fila del pedido corta con «…» (`numberOfLines={1}`), y la línea de Hoy pasa a dos renglones, igual que en el diseño.

## Diferencias

| #   | Diferencia                                                                                                                                                                                                                                                                     | Tipo                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 1   | Falta el botón «Continuar con Apple» en los teléfonos 3 y 5 (y el pedido queda con un botón menos).                                                                                                                                                                            | justificada (`appleSignIn = false`, DECISIONS)           |
| 2   | Los datos de ejemplo: el diseño dibuja «Piernas A», PR de 140 × 5, «1/4» y 14 series; la vista web tiene un día «Día 1» con dos ejercicios, y el historial son los tres entrenos de la prueba («Día 1», «mié 9»). Hoy muestra además la fila «Entreno libre» que A7 no dibuja. | justificada (contenido; las pantallas ya existían)       |
| 3   | Resumen (2): el diseño es un recorte de tres ejercicios con «Guardar y volver» abajo; la app es el Resumen completo (grilla de 4 datos, notas), y el recuadro queda entre la grilla y la tabla.                                                                                | justificada (el Resumen real, P04)                       |
| 4   | Aviso sin señal (4): flota a `insets.top + 64` (altura del toast de la app), unos 6 pt más abajo que el diseño, y tapa la fila de datos de Entrenando; el diseño lo dibuja sobre un hueco.                                                                                     | justificada (misma regla que el resto de los avisos)     |
| 5   | Botones del pedido (3 y 5): el diseño los deja 3 pt más abajo (el enlace «Ahora no» centrado a 67 pt del borde); `KeyboardDock` deja 46 pt como mínimo en todas las pantallas de cuenta.                                                                                       | justificada (`KeyboardDock`, DECISIONS «Cuenta base»)    |
| 6   | Borde superior: 59 en la vista web contra 58 del diseño.                                                                                                                                                                                                                       | justificada (insets de iPhone actuales, `PreviewInsets`) |
| 7   | El reloj y el «5G» de la barra de estado del diseño no están en la app web (el overlay de `compare.cjs` dibuja 9:41).                                                                                                                                                          | justificada (herramienta)                                |
| 8   | La tipografía del número de la línea («2») usa Barlow Condensed Bold 17 (nuevo token `marginNum`); el diseño usa la misma familia con el peso del `<b>`.                                                                                                                       | sin diferencia (medida igual)                            |

No se encontraron diferencias de ancho, padding, letra, colores, alineación ni textos cortados en la línea de Hoy, el
recuadro del Resumen, el pedido y el aviso: los tamaños (línea 48 de alto, puntos de 8, casillas de 44, filas de 44) y los
colores salen de los tokens del diseño.
