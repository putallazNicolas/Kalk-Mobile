# Smoke de accesorios: el caso del dueño

Recorrido a mano con Playwright sobre la vista web (393 × 852), cargando los datos por la interfaz: Perfil → rutina
con "Jalón al pecho" (3 series) → Entrenando → Resumen → Progreso → switch apagado. El mismo caso corre en Jest en
`apps/mobile/src/test/accessoriesSmoke.test.tsx` (pasa).

| Paso                     | Qué muestra                                                                                                             | Resultado |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------- |
| `01-perfil`              | Switch "Accesorios por serie" prendido, Straps y Muñequeras tildados, "2 elegidos"                                      | Pasa      |
| `02-entrenando`          | Jalón nunca hecho: chip Straps prendido en la serie 1 y marca STRAPS en la 2 y la 3 (Muñequeras no sale: es de empujes) | Pasa      |
| `03-serie3-sin-straps`   | Series 1 y 2 hechas con STRAPS; Straps apagado en la serie 3                                                            | Pasa      |
| `04-completas`           | Las tres series hechas (60 × 10, 60 × 10, 55 × 10)                                                                      | Pasa      |
| `05-resumen`             | Mejor serie 60 × 10 con la marca STRAPS                                                                                 | Pasa      |
| `06-resumen-series`      | Sección SERIES: 1 y 2 con STRAPS, la 3 sin marca                                                                        | Pasa      |
| `07-progreso`            | Jalón al pecho con "Todas · Con straps · Sin straps"                                                                    | Pasa      |
| `08-progreso-sin-straps` | "Sin straps": mejor serie 55 × 10                                                                                       | Pasa      |
| `09-progreso-con-straps` | "Con straps": mejor serie 60 × 10                                                                                       | Pasa      |
| `10-perfil-apagado`      | Switch apagado, sin la lista de accesorios                                                                              | Pasa      |
| `11-progreso-apagado`    | Progreso sin el segmentado de accesorios                                                                                | Pasa      |
| `12-resumen-apagado`     | Resumen del mismo entreno sin marca ni sección SERIES                                                                   | Pasa      |
| `13-entrenando-apagado`  | Entreno nuevo de Jalón: sin chips ni marcas (ANTERIOR 60 × 10 / 55 × 10)                                                | Pasa      |

Hallazgo (no se arregla en este paso): en la web el chip no expone `aria-checked` (react-native-web no traduce
`accessibilityState.checked` del rol `switch`), así que el script mira el ✓ del chip para saber si está prendido. En iOS
`accessibilityState` funciona; si se quiere en web, el chip tendría que pasar también `aria-checked`.

El script: `walkthrough.cjs` (`node walkthrough.cjs <carpeta>` con la vista web servida en `URL`, por defecto
`http://localhost:8199/`).
