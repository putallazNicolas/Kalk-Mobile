# Series con unidad (`fix/series-con-unidad`)

Una serie hecha ya no se escribe "10 × 11" (¿10 kg × 11 reps o al revés?): lleva la unidad ("10 kg × 11", "22 lb × 11",
"0:45", "10 kg × 0:45", "12 reps"), desde `apps/mobile/src/lib/formatSet.ts`. En las celdas angostas de GroupTable va
"20kg×11" con la unidad chica y gris. Capturas: vista web a 393 × 852 (insets de iPhone).

Artboards: `SS2-Entrenando` (celdas, grupo hecho) lado a lado con `tools/design-compare/`. `P03`, `P03b`, `P04` y `P09` no se
pueden renderizar acá (cargan `./support.js`, que no está en `design/`): la comparación es con su HTML (ANTERIOR 17 px
`#7C7C82`, "mejor" 17 px/700 blanco, fila de serie y tabla del Resumen) y las capturas de la app van solas.

| Imagen                              | Qué muestra                                                      |
| ----------------------------------- | ---------------------------------------------------------------- |
| `01-grouptable-celdas.png`          | SS2 (c) y app: celdas "80kg×8", "100kg×11", panel "ant. —"       |
| `02-grouptable-6-vueltas.png`       | 6 vueltas: scroll, columnas de 72 pt, números a 17 pt            |
| `03-grupo-hecho.png`                | `GroupDoneRow`: "Press banca 80 kg × 8 · Dominadas 100 kg × 11"  |
| `04-entrenando-anterior.png`        | ANTERIOR "80 kg × 8", "82,5 kg × 8" (SetRow)                     |
| `05-entrenando-mejor-colapsado.png` | Ejercicio colapsado: "3/3 · mejor 82,5 kg × 8"                   |
| `06-extremo-anterior-187-5.png`     | Extremo: ANTERIOR "187,5 kg × 12" entra en su columna            |
| `07-extremo-mejor-190.png`          | Extremo: "mejor 190 kg × 12" y tarjeta SESIÓN COMPLETA           |
| `08-resumen-extremo.png`            | Resumen, "187,5 kg × 12" en la tabla (antes se cortaba)          |
| `09-resumen.png`                    | Resumen: récord "85 kg × 7", tabla "MEJOR SERIE POR EJERCICIO"   |
| `10-progreso-tooltip.png`           | Progreso: tooltip "MEJOR SERIE 85 kg × 6", "MEJOR PESO … 5 reps" |
| `11-progreso-historial.png`         | Progreso: historial "87,5 kg × 5"                                |

## Diferencias

Errores (corregidos):

1. La columna "SERIE" de la tabla del Resumen medía 88 pt y cortaba "187,5 kg × 12" con "…": ahora 112 pt.
2. En el récord del Resumen, la "g" de "kg" tocaba la etiqueta "+0,3 kg": el espacio entre ambos sube de 2 a 6 pt.
3. Los campos KG mostraban el peso guardado con punto ("82.5") junto al "82,5 kg" de ANTERIOR: `weightToInput` ahora usa coma ("82,5"); escribir "82,5" o "82.5" guarda 82,5 (`lib/format.test.ts`). `04` y `06` recapturadas.
4. En GroupTable, las celdas con unidad no entraban en 44 pt sin achicar el número: columna mínima de 60 pt (3 vueltas
   entran, 4 o más se desplazan) y 72 pt al desplazarse; la unidad es de 11 pt y los números siguen a 17 pt.

Diferencias justificadas (en `docs/DECISIONS.md`):

- Todas las artboards escriben "80 × 8" sin unidad: es justamente lo que pidió el dueño cambiar.
- Celdas de GroupTable "20kg×11" sin espacios, y columnas de 60/72 pt en vez de 44/52 pt (SS2 c dibuja 5 vueltas sin unidad).
- Peso corporal: "12 reps" (celda angosta: "12"); QuickAdd "3 series · 30 kg × 10".
- La notificación de descanso no arma textos de serie, así que no cambió (nada que mirar en el iPhone por esto).

Test que impide volver atrás: `src/test/noBareSets.ts` (`expectNoBareSets`) corre sobre Entrenando, Resumen, Progreso y
GroupTable y falla si queda un "<n> × <n>" sin unidad en un texto o etiqueta (los textos de plan llevan
`testID="plan-text"`), con su propio test en `noBareSets.test.tsx`.
