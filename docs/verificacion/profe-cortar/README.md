# Verificación: cortar el vínculo (P9, `feat/profe-cortar`)

Lado a lado con las artboards `P9-Cortar-vinculo` (393 × 852, insets de iPhone 59/34). Android con `?android=1`.

| Imagen                                           | Pantalla                                               |
| ------------------------------------------------ | ------------------------------------------------------ |
| `1-mis-profes.png`, `5-android-mis-profes.png`   | Mis profes con «Dejar» (borde danger)                  |
| `2-dejar-confirmar.png`, `6-android-dejar.png`   | Confirmación de «Dejar»                                |
| `3a-ficha-menu.png`                              | Ficha del alumno, menú ⋯ con «Quitar alumno»           |
| `3-quitar-confirmar.png`, `7-android-quitar.png` | Confirmación de «Quitar alumno»                        |
| `4-aviso-rutinas.png`                            | Aviso de una sola vez en Rutinas cuando el profe corta |

## Diferencias

Errores corregidos tras la primera captura: fila de Mis profes (textos a la izquierda, botón centrado a la derecha),
etiqueta «Dejar» cortada en el diálogo («Dejar de e…»), aviso escondido por el estado vacío (ahora va arriba del cuerpo).

Justificadas:

- Las capturas de las confirmaciones salen de la vista web, que no tiene `Alert`: ahí se usa el `ConfirmDialog` de la app
  como alternativa (título en mayúsculas, botón «Dejar» / «Quitar»). En el teléfono es `Alert.alert` nativo con los
  textos de P9 («Dejar de entrenar» destructivo, «Cancelar»): se mira en el iPhone y en Android.
- La vista previa no tiene rutinas locales: la fila no muestra «· Fuerza 4 días», el aviso dice «Lo que armó para vos» y
  no aparece la rutina con «antes de Lucía · tuya». Con datos reales se ve el nombre (cubierto en `coachCut.test.tsx`).
- El borde del aviso es el de las tarjetas de la app, no el más claro del diseño.
- Nombres largos y estado vacío se cubren en los tests; el diálogo nativo y el gesto de volver: mirar en el iPhone.
