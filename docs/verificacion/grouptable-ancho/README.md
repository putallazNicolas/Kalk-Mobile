# GroupTable a todo el ancho (`fix/grouptable-ancho`)

Artboard: `design/SS2-Entrenando.dc.html` vista (c) planilla (teléfonos 6 y 7 de `compare.cjs list`) y
`design/S8-Notas-Superseries.dc.html` §3 GroupTable. App: vista web a 393 × 852 con los insets de iPhone, armada por
la UI (Entreno libre, "Agregar serie" en cada ejercicio, "Agrupar con…"). Izquierda: diseño. Derecha: app.

| Imagen                               | Caso                                                           |
| ------------------------------------ | -------------------------------------------------------------- |
| `01-superserie-2-vueltas.png`        | Superserie de 2, 2 vueltas                                     |
| `02-superserie-3-vueltas.png`        | Superserie de 2, 3 vueltas                                     |
| `03-superserie-6-vueltas-scroll.png` | 6 vueltas: scroll, nombres fijos, vuelta en curso (V5) a vista |
| `04-grupo-6-ejercicios.png`          | Grupo de 6 ejercicios, 3 vueltas (contra el circuito de 4)     |
| `05-nombre-largo.png`                | Ejercicio "Press inclinado con mancuernas en banco 30°"        |
| `06-palabra-larga.png`               | "Hiperextensiones": 2 líneas antes de cortar                   |
| `07-miembro-por-tiempo.png`          | Plancha (por tiempo), celda "0:03"                             |
| `08-grupo-hecho.png`                 | `GroupDoneRow` contra la artboard 3 de SS2                     |

Medido en el DOM (393 pt): el borde derecho de la última celda queda a 366 y el del panel de carga a 368; el
izquierdo a 27 y 25. Las columnas de vuelta miden lo mismo entre sí (154 pt con 3 vueltas).

## Diferencias

Errores (corregidos en este PR):

1. La grilla usaba columnas fijas de 44 pt y dejaba más de la mitad de la card vacía: ahora la columna de nombres
   (96 pt) y las vueltas (`flex: 1`, mínimo 44 pt) reparten todo el ancho, alineadas con la leyenda y el panel de carga.
2. Nombre del ejercicio cortado ("Domina…"): la columna de nombres sube a 96 pt, el nombre tiene 2 líneas antes de cortar
   y, si es una sola palabra muy larga, se corta dentro de su columna (antes pasaba por debajo de las celdas).
3. Con 6 o más vueltas (o 5 en una pantalla angosta) la grilla se desplaza en horizontal con la columna de nombres fija,
   columnas de 52 pt (caben "100×11" y "1:30" sin achicar la letra), encajadas de a una y con la vuelta en curso a la vista.
4. El borde grueso de "Te toca" ensanchaba su columna 2 pt respecto de las otras: cada celda va en un contenedor sin borde.
5. Encabezado de la card: el rótulo ("SUPERSERIE A · VUELTA 2 DE 3") y el nombre corto se cortaban con "…" porque el ⋯ de
   S8 §3 quita 44 pt; ahora pasan a 2 líneas ("VUELTA n DE m" siempre junto).
6. `GroupDoneRow`: el título era una etiqueta chica y la artboard lo dibuja con la letra de título (la de la fila
   "SENTADILLA TRASE…"), y lo mejor de cada miembro va en negrita y blanco; corregido.

7. Nombres: se quitó la regla de la "última palabra"; la columna muestra el nombre completo (2 líneas, "…") y el
   encabezado junta los nombres completos ("Press banca + Sentadilla búlgara", 2 líneas, "…").
8. Panel de carga: la unidad ("KG" / "REPS") va dentro de la caja de 56 pt, debajo del número, como SS2 (c); las
   etiquetas de accesibilidad no cambian.
9. Barra de descanso: "DESCANSO · ENTRE VUELTAS" partía en 2 renglones; ahora entra en uno (`numberOfLines={1}`,
   menos espaciado de letras, ⋯ y +15 s más angostos).

Diferencias justificadas (anotadas en `docs/DECISIONS.md`):

- Las celdas dicen "80×8" y no "80 × 8": con 5 vueltas a 44 pt no entra con espacios (formato fijo en `doneCell`).
- La grilla va 2 pt adentro del panel de carga (la artboard tiene ~4 pt) para que 5 vueltas de 44 pt entren en 393 pt.
- La artboard no dibuja el ⋯ del encabezado ni el ícono de reloj del chip de descansos; S8 §3 sí pide el ⋯ (gana S8) y
  el reloj es una diferencia previa a este arreglo.
- Con 6 vueltas el scroll queda al final y asoma unos puntos de la columna anterior pegada a los nombres (es el límite
  del scroll, no un recorte del layout).
  `GroupRow` (grupo sin empezar, fila compacta) no tiene artboard en SS2 y no cambió.
