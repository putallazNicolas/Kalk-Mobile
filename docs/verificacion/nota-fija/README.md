# Nota fija y NoteComposer (`feat/nota-fija`)

Artboards: `design/N1-Nota-fija.dc.html` (teléfonos 0, 1 y 2 de `compare.cjs list`), spec `design/S10-Notas-Notas.dc.html` §2
(PinnedNote, NoteComposer, RestBar, Otros lugares) y flujo `design/N4-Prototipo-Notas.dc.html`. App: vista web a 393 × 852 con
insets de iPhone y teclado simulado (`?kb=291`: la hoja y la fila de atajos se apoyan en la altura medida del teclado, la misma
estrategia que Entrenando). Izquierda: diseño. Derecha: app.

| Imagen                             | Caso                                                              |
| ---------------------------------- | ----------------------------------------------------------------- |
| `01-linea-larga-una-linea.png`     | Nota de 120+ caracteres: una línea con elipsis                    |
| `02-sin-nota.png`                  | Sin nota todavía: borde punteado y "Nota fija: asiento…"          |
| `03-emoji.png`                     | Nota con emoji                                                    |
| `04-composer-3-lineas.png`         | Composer con nota larga (3 líneas visibles), atajos, Listo        |
| `05-composer-atajos.png`           | "Asiento" y "Agarre" encadenados con " · "                        |
| `06-composer-emoji.png`            | Composer con emoji                                                |
| `07-composer-ultimo-ejercicio.png` | EJERCICIO 4 DE 4 con teclado: la hoja entera sobre el teclado     |
| `08-composer-con-descanso.png`     | Descanso corriendo: barra oculta, chip "DESCANSO 1:57" en la hoja |
| `09-panel-superserie-4.png`        | Panel de carga de una superserie de 4 con la nota del miembro     |
| `10-ejercicio-por-tiempo.png`      | Plancha (por tiempo) con nota fija                                |

Flujo contra N4: tocar la nota → hoja con el texto actual; "Asiento" escribe "Asiento: "; con texto, el atajo antepone " · ";
"Borrar" vacía el campo (no cierra); "Listo", tocar afuera o deslizar hacia abajo guardan y cierran (se recortan espacios y
separadores del final; vacío borra la nota). Cubierto en `src/test/fixedNote.test.tsx`.

## Diferencias

- Contenido (rutina "Torso A" vs. entreno libre, números, teclado dibujado): datos y teclado del sistema, no UI.
- Justificada: el texto de ayuda de N1 ("…en cualquier rutina") es el de la artboard; la app usa el de N4 ("Se ve cada vez que
  hagas press banca."), que es el del flujo aprobado y entra en una línea.
- Justificada: en la web la barra de atajos se dibuja arriba del bloque gris que simula el teclado; en el iPhone va pegada al
  teclado real por altura medida (no `InputAccessoryView`, deprecado).
- Error corregido durante la revisión: la nota quedaba pegada al nombre del ejercicio sin descanso; ahora tiene aire arriba.
- Lo que no se simula en web (háptico y vibración del chip al terminar el descanso con la hoja abierta, deslizar para guardar,
  el teclado real) está en la lista de abajo.

## Mirar en el iPhone

1. Tocar la nota fija: la hoja sube con el teclado, el campo y "Listo" nunca quedan tapados (también en el último ejercicio y
   en el panel de una superserie).
2. Los cinco atajos arriba del teclado escriben "Asiento: "… sin cerrar el teclado.
3. Con el descanso corriendo: la barra de descanso se esconde, el chip de la hoja sigue contando; al llegar a cero vibra el chip
   y suena el háptico, y la hoja sigue abierta. La notificación de fin de descanso suena igual.
4. Deslizar la hoja hacia abajo y tocar afuera guardan; Borrar + Listo borra la nota.
5. Armar día: "Nota fija del ejercicio" y Crear/Editar ejercicio: "Nota fija" editan el mismo texto.
