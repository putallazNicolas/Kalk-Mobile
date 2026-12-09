# Verificación · Cuenta, datos y nube (A4)

Izquierda: artboard `design/A4-Pasando-datos.dc.html` a 393 × 852. Derecha: la misma pantalla en la vista web
(iPhone con insets 59/34; Android con `?android=1`). Parámetros: `?guest=0&upload=88/142`, `&offline=1`, `?reabierta=1`,
`download=3/4`, `merged=12/142`.

| Phone                               | iPhone                           | Android                           |
| ----------------------------------- | -------------------------------- | --------------------------------- |
| A4-0 Pasando tus datos              | `A4-0-subiendo-iphone.png`       | `A4-0-subiendo-android.png`       |
| A4-1 Sin señal a mitad              | `A4-1-sin-senal-iphone.png`      | `A4-1-sin-senal-android.png`      |
| A4-2 App reabierta                  | `A4-2-reabierta-iphone.png`      | `A4-2-reabierta-android.png`      |
| A4-3 Bajando tu cuenta              | `A4-3-bajando-iphone.png`        | `A4-3-bajando-android.png`        |
| A4-4 Historial con nube · sin señal | `A4-4-historial-nube-iphone.png` | `A4-4-historial-nube-android.png` |
| A4-5 Listo · se juntaron            | `A4-5-listo-iphone.png`          | `A4-5-listo-android.png`          |

Extremos (solo app): `extremo-200-entrenos-*` (88 de 200), `extremo-bajando-142-*` (10 de 142), `extremo-sin-senal-bajando-*`
(sin señal a mitad de la bajada). Con 200 entrenos el número, la barra y la fila siguen en rango y sin cortes.

## Diferencias

| Diferencia                                                                                               | Tipo                                                |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Rutinas muestra `4 de 4` / `4 + 1` en el diseño; en la web no hay rutinas, así que la fila va sin número | Justificada (DECISIONS: el motor no cuenta rutinas) |
| Bajando: «Récords» sale como pendiente/activa con el total real; el diseño la dibuja completa con 142    | Justificada (datos de ejemplo del diseño)           |
| Listo: Rutinas sin «4 + 1»                                                                               | Justificada (idem)                                  |
| Listo: el check estaba 18 pt más arriba que el diseño                                                    | Error, corregido (`topSpace` 58)                    |

| A4-4: el diseño es la pantalla de un ejercicio (con flecha y gráfico de relleno); la app lo muestra en la pestaña Progreso, con su gráfico y resumen semanal encima. La lista, la nube (16 pt, gris), los números atenuados y el aviso coinciden | Justificada (la pantalla de ejercicio del diseño no existe como ruta; la lista es la misma) |
| A4-4: la nube era 14 pt contra ~16 del diseño | Error, corregido |
| A4-4: filas con «Día 1 · 1 serie» en vez del día de la fila de ejemplo | Justificada: la vista web marca filas locales como nube con `?cloud=1`; las reales del digest muestran solo el día |

## Entreno viejo (Resumen)

El diseño no tiene artboard para este estado (S11 solo da los textos), así que van solo capturas de la app, con datos
reales de la vista web (4 entrenos de Sentadilla creados en la UI) y `?cloud=1`: `viejo-online-bajando-*` («Bajando el
entreno…», `?cloud=downloading`), `viejo-online-resultado-*` (ya bajado, editable), `viejo-sin-senal-*` (digest con el
aviso, sin editar ni borrar) y `viejo-error-*` («No pudimos bajar el entreno» con «Reintentar», `?cloud=error`). Los
estados `downloading`/`error` se fijan con un parámetro solo de la web porque la vista no tiene servidor; los reales los
cubre `openOldWorkout.test.tsx`.

## Recorrido de A10 (prototipo)

Bienvenida → email → código → A4 → Hoy. La app real hace lo mismo: tras verificar abre A4 con el avance real de
`firstUpload`/`bootstrap`; sin señal pausa (barra amarilla, aviso) y retoma sola al volver; al cerrar la app a mitad, Hoy
reabre A4. El botón «sin señal» del prototipo equivale a `&offline=1`. El prototipo muestra siempre «Listo» con un texto fijo;
la app muestra «Juntamos los dos…» solo si hubo `merged` y, si no, «N entrenos en tu cuenta» (o va directo a Hoy si no
se movió nada). El margen de 3 entrenos y el gate siguen el mismo orden; en la app «Volvió la señal» sale al enfocar Hoy.

## Para mirar en el iPhone

Modo avión durante A4; matar la app a mitad de la subida y reabrir; login real contra el servidor; bajar un entreno viejo con
señal; nube en Historial/Progreso desde un bootstrap real.
