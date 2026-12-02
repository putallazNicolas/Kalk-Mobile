# Accesorios en Resumen, detalle y Progreso (AC3)

Artboard `design/AC3-Resumen-e-historial.dc.html` (teléfonos 0, 1 y 2) contra la vista web a 393 × 852. Datos:
dos entrenos «Piernas A» con accesorios registrados; el segundo tiene series con 0, 1 y 3 accesorios
(«STRAPS · CINTURÓN · MUÑEQUERAS») y un nombre largo («Extensión de tríceps sobre la cabeza»). Peso muerto rumano
105 × 10 con straps es PR de la combinación (el absoluto sigue siendo 110 × 10 sin nada).

| Imagen                 | Caso                                                                  |
| ---------------------- | --------------------------------------------------------------------- |
| `1-resumen.png`        | Mejor serie por ejercicio con la marca debajo del nombre              |
| `2-resumen-pr.png`     | «Tres luces blancas» con el PR por combinación y su marca             |
| `3-detalle-series.png` | Cada serie con sus accesorios a la derecha (0, 1 y 3), PR en la serie |
| `4-progreso-todas.png` | Progreso, «Todas» (igual que antes)                                   |
| `5-progreso-con.png`   | Progreso, «Con straps»: el récord y el gráfico de ese grupo           |

## Diferencias

| Diferencia                                                                                               | Veredicto                                                                |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| La tabla del Resumen tiene la columna e1RM y su encabezado; la artboard no                               | Justificada: es la tabla existente (P04), AC3 solo agrega la marca.      |
| El detalle por serie es una sección «SERIES» del Resumen, no una pantalla con fecha y ⋯                  | Justificada (`docs/DECISIONS.md`): la app no tiene pantalla de detalle.  |
| Progreso: el selector de ejercicio existente queda arriba del segmentado (la artboard muestra el título) | Justificada: es el selector de P09; el segmentado va debajo como en AC3. |
| Marca: 9,5 pt en mayúsculas, contorno 1 px `textDisabled`, radio 5, ancho del texto                      | Sin diferencias visibles.                                                |
| Nombre largo: hace dos líneas y la marca de 3 accesorios entra entera                                    | Sin recortes.                                                            |

## Mirar en el iPhone

- Que la marca de tres accesorios entre a la derecha de la fila en el ancho real (Barlow con la métrica de iOS).
