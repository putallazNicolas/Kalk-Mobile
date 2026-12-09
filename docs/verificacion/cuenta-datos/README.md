# Verificación · Cuenta, datos y nube (A4)

Izquierda: artboard `design/A4-Pasando-datos.dc.html` a 393 × 852. Derecha: la misma pantalla en la vista web
(iPhone con insets 59/34; Android con `?android=1`). Parámetros: `?guest=0&upload=88/142`, `&offline=1`, `?reabierta=1`,
`download=3/4`, `merged=12/142`.

| Phone                    | iPhone                      | Android                      |
| ------------------------ | --------------------------- | ---------------------------- |
| A4-0 Pasando tus datos   | `A4-0-subiendo-iphone.png`  | `A4-0-subiendo-android.png`  |
| A4-1 Sin señal a mitad   | `A4-1-sin-senal-iphone.png` | `A4-1-sin-senal-android.png` |
| A4-2 App reabierta       | `A4-2-reabierta-iphone.png` | `A4-2-reabierta-android.png` |
| A4-3 Bajando tu cuenta   | `A4-3-bajando-iphone.png`   | `A4-3-bajando-android.png`   |
| A4-5 Listo · se juntaron | `A4-5-listo-iphone.png`     | `A4-5-listo-android.png`     |

Extremos (solo app): `extremo-200-entrenos-*` (88 de 200), `extremo-bajando-142-*` (10 de 142), `extremo-sin-senal-bajando-*`
(sin señal a mitad de la bajada). Con 200 entrenos el número, la barra y la fila siguen en rango y sin cortes.

## Diferencias

| Diferencia                                                                                               | Tipo                                                                                                                                |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Rutinas muestra `4 de 4` / `4 + 1` en el diseño; en la web no hay rutinas, así que la fila va sin número | Justificada (DECISIONS: el motor no cuenta rutinas)                                                                                 |
| Bajando: «Récords» sale como pendiente/activa con el total real; el diseño la dibuja completa con 142    | Justificada (datos de ejemplo del diseño)                                                                                           |
| Listo: Rutinas sin «4 + 1»                                                                               | Justificada (idem)                                                                                                                  |
| Listo: el check estaba 18 pt más arriba que el diseño                                                    | Error, corregido (`topSpace` 58)                                                                                                    |
| A4-4 (historial de Progreso con nube) sin captura                                                        | Justificada: la nube viene de un bootstrap real; el ícono y el aviso sin señal están cubiertos por tests y `?cloud=1` en el Resumen |
| Resumen de un entreno viejo (online/offline) sin captura                                                 | Justificada: la web no tiene servidor; los estados (bajado, sin señal, notFound, error) los cubre `openOldWorkout.test.tsx`         |

## Recorrido de A10 (prototipo)

Bienvenida → email → código → A4 → Hoy. La app real hace lo mismo: tras verificar abre A4 con el avance real de
`firstUpload`/`bootstrap`; sin señal pausa (barra amarilla, aviso) y retoma sola al volver; al cerrar la app a mitad, Hoy
reabre A4. El botón «sin señal» del prototipo equivale a `&offline=1`. El prototipo muestra siempre «Listo» con un texto fijo;
la app muestra «Juntamos los dos…» solo si hubo `merged` y, si no, «N entrenos en tu cuenta» (o va directo a Hoy si no
se movió nada). El margen de 3 entrenos y el gate siguen el mismo orden; en la app «Volvió la señal» sale al enfocar Hoy.

## Para mirar en el iPhone

Modo avión durante A4; matar la app a mitad de la subida y reabrir; login real contra el servidor; bajar un entreno viejo con
señal; nube en Historial/Progreso desde un bootstrap real.
