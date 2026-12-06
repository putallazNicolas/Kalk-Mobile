# Nota de hoy en Entrenando (`feat/nota-de-hoy`)

Artboards: `design/N2-Nota-del-dia.dc.html` (teléfonos 0 a 4), spec `design/S10-Notas-Notas.dc.html` §2 (LastTimeNote, CardFooter,
ExerciseDoneRow, GroupTable) y flujo `design/N4-Prototipo-Notas.dc.html`. App: vista web a 393 × 852 con insets de iPhone y
teclado simulado (`?kb=291`). Izquierda: diseño. Derecha: app.

| Imagen                             | Caso                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `01-sin-nota.png`                  | Pie de la card: "+ Serie" y "Nota de hoy", los dos punteados                                         |
| `02-con-nota.png`                  | Con nota: el segundo botón se rellena en raised con el texto en itálica                              |
| `03-la-ultima-vez.png`             | "LA ÚLTIMA VEZ" bajo la nota fija (la nota viene del entreno anterior, hecho en la misma sesión web) |
| `04-composer-vacio.png`            | NoteComposer en modo "hoy": globo, atajos Pesada / Liviana / Molestia / Buena técnica                |
| `05-composer-atajos.png`           | "Pesada · Molestia" encadenados con " · "                                                            |
| `06-composer-3-lineas.png`         | Nota larga, 3 líneas visibles                                                                        |
| `07-composer-emoji.png`            | Emoji                                                                                                |
| `08-composer-ultimo-ejercicio.png` | EJERCICIO 4 DE 4 con teclado: la hoja entera arriba del teclado                                      |
| `09-composer-con-descanso.png`     | Descanso corriendo: barra oculta y chip "DESCANSO" en la hoja                                        |
| `10-card-colapsada.png`            | Card terminada con la línea de la nota de hoy (globo + itálica)                                      |
| `11-panel-sin-nota.png`            | Panel de superserie de 4: nota fija + botón "Hoy" de 32 pt                                           |
| `12-panel-con-nota.png`            | Panel con la nota de hoy del miembro (botón "Hoy" relleno)                                           |
| `13-ejercicio-por-tiempo.png`      | Plancha (por tiempo): mismo pie                                                                      |

Flujo contra N4 hecho en la web: Nota de hoy → escribir / atajos → Listo → el botón muestra el texto → completar la serie →
la card colapsa con la línea de nota → Finalizar → nuevo entreno: "LA ÚLTIMA VEZ" con esa nota. Tocar afuera guarda; Borrar
vacía el campo; Listo con el campo vacío borra la nota (`src/test/todayNote.test.tsx`).

## Diferencias

- Contenido (rutina "Torso A", "Fullbody A" vs. entreno libre, números, teclado dibujado): datos, no UI.
- Justificada: con nota, el botón de nota ocupa 1,4 partes (como N4) y se corta con "…" en una línea.
- Justificada: en el panel de la superserie, nota fija y "Hoy" van en la misma fila (la nota fija cede ancho), como en N2 3.
- Errores corregidos en la comparación: el texto de "LA ÚLTIMA VEZ" iba a 14 pt y pasa a 13 (S10); el botón "Hoy" estaba
  punteado y pasa a borde fino sólido con texto blanco (N2 3).
- No se simula en web: háptico y vibración del chip, deslizar para guardar, teclado real.

## Mirar en el iPhone

1. Nota de hoy en el último ejercicio y en el panel de una superserie con el teclado real: nada queda tapado.
2. Con el descanso corriendo la barra se esconde; el chip vibra al llegar a cero y la hoja sigue abierta.
3. "La última vez" no muestra la nota de un entreno borrado ni la de hoy (probado en `todayNote.test.tsx`; mirar con datos reales).
4. Card colapsada: tocar la línea de nota abre la hoja sin abrir la card.
