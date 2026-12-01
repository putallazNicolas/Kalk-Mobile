# Verificación de pantallas · `fix/verificacion-pantallas`

Comparación lado a lado (diseño | app en la vista web a 393 × 852, insets de iPhone) de las pantallas cambiadas en los
últimos lotes que no tenían comparación. Las hojas nativas se ven como páginas completas en la web (sin grabber, con el
título bajo la Dynamic Island): se compara el contenido. Contenido extremo: 6 ejercicios con nombres largos, grupo de 6,
nombre de rutina largo, nombre nuevo largo, Hoy vacío en 375 × 667.

Las imágenes de la app tomadas **después** de los arreglos son las que están acá. Estado: **error** = se arregló en esta
rama; **justificada** = anotada en `docs/DECISIONS.md` (2026-12-01); **dudosa** = anotada sin tocar.

## 1 · Armar día con grupo y modo Agrupar (SS1)

![Lista](ss1-a-lista.png) ![Modo Agrupar](ss1-c-select2.png) ![Grupo](ss1-d-grupo.png)

| Diferencia                                                                                                                   | Tipo                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Filas con número grande, "3 × 10" y descanso; SS1 las dibuja resumidas                                                       | Justificada (P07b)                                                                     |
| Casilla de selección arriba a la izquierda (SS1 centrada) porque la fila es más alta                                         | Justificada                                                                            |
| Tras "Agrupar (2)" no aparecía el toast "Superserie A armada · Deshacer"                                                     | **Error, arreglado** (toast `success` con Deshacer)                                    |
| Caja del grupo: dos columnas de flechas (miembro + bloque), la del bloque sin marco y "flotando"                             | **Error, arreglado** (`MoveArrows framed`: chip propio)                                |
| Grupo de 6 con nombres largos: "SENTADILLA ISOMÉTRI…" (las dos columnas de flechas comen el ancho)                           | **Error, arreglado** (nombre del miembro a 2 líneas) · ver `extremo-grupo-6-largos`    |
| Icono de enlace naranja y título blanco; chip de descansos en píldora clara (SS1: gris, esquinas 12)                         | **Error, arreglado** (icono `textBody`, título `textSecondary`, chip `background` r12) |
| Las flechas del bloque en SS1 no existen                                                                                     | Justificada (texto de S8)                                                              |
| Barra inferior "Cancelar / Agrupar (n)" con "Cancelar" gris a la izquierda (SS1: "Cancelar" naranja arriba + texto de ayuda) | Dudosa: la barra ya tiene el inset de abajo (A1); la ayuda "Elegí 2 o más…" no está    |

## 2 · GroupSheet (SS1, parte de la hoja)

![GroupSheet](gs-a.png)

| Diferencia                                                                                           | Tipo                                                                |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Eyebrow "DESCANSOS DEL GRUPO" y título "SUPERSERIE A" (SS1: "SUPERSERIE A · 2 EJERCICIOS" / nombres) | **Error, arreglado** (eyebrow con cantidad, título con los nombres) |
| Pickers sin tarjeta y sin "· DE A1 A A2" / "· DESPUÉS DE A2"                                         | **Error, arreglado** (tarjeta `surface`, etiquetas con A1…An)       |
| Preset 0 decía "Sin descanso" en dos líneas (SS1: "0:00")                                            | **Error, arreglado** (`RestPicker zeroLabel`)                       |
| Faltaba el texto "Mientras están agrupados…"                                                         | **Error, arreglado**                                                |
| "Desagrupar" botón rosa lleno pegado a los pickers (SS1: texto rosa abajo)                           | **Error, arreglado** (`dangerGhost`, al pie)                        |
| Título con la lista completa de nombres (SS1 los abrevia); ícono de papelera                         | Justificada                                                         |

## 3 · QuickAddSheet (G1)

![Recientes](q-f-recents.png) ![Crear sin salir](q-i-crear-espalda.png) ![Toast](tt-a-toast.png)

| Diferencia                                                                                                                                                                         | Tipo                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| "Varios" era un botón con borde junto al buscador y había "Listo" arriba; G1: "Varios" es la acción de la cabecera                                                                 | **Error, arreglado** (`SheetHeader action`)                                                                 |
| Eyebrow "EN EL ENTRENO" que G1 no tiene                                                                                                                                            | **Error, arreglado** (`eyebrow` opcional)                                                                   |
| Buscador sin borde naranja al enfocar, esquinas chicas, placeholder "Buscar o crear un ejercicio"                                                                                  | **Error, arreglado** (borde `accent`, radio 14, "Buscar o crear")                                           |
| Recientes: filas con línea divisoria, "+" relleno y fecha pegada al detalle (G1: tarjetas, "+" con borde, fecha a la derecha)                                                      | **Error, arreglado**                                                                                        |
| Tag "TIEMPO" naranja (G1: gris)                                                                                                                                                    | **Error, arreglado**                                                                                        |
| "Repetir un entreno libre": ícono a la derecha, título "Libre · fecha", sin borde fuerte (G1: ícono a la izquierda, título = nombre, subtítulo con fecha · n ejercicios · nombres) | **Error, arreglado**                                                                                        |
| "Crear «…»": campo "Nombre" duplicando el buscador, chips en una fila que scrollea, sin tarjeta ni ayuda                                                                           | **Error, arreglado** (tarjeta "NUEVO · NOMBRE", chips en varias filas, ayuda; el nombre es el del buscador) |
| Toast de "agregado": ícono de papelera y borde neutro (G1: check verde y borde verde)                                                                                              | **Error, arreglado** (`showUndoToast tone: 'success'`)                                                      |
| "Crear y agregar" fijo abajo, chips de los 14 grupos (G1: dentro de la tarjeta, 6 chips); coincidencias ocultas al crear                                                           | Justificada (teclado, A3)                                                                                   |
| Chips de 44 pt de alto (G1 ~36): la tarjeta con 14 grupos ocupa ~5 filas                                                                                                           | Dudosa                                                                                                      |
| Contorno amarillo del navegador sobre el buscador                                                                                                                                  | Solo web (foco del `<input>`)                                                                               |
| Tarjeta del ejercicio sin la línea "Como la última vez (jue 8) · Descanso 1:30" de G1 (tablero "LISTO")                                                                            | Dudosa: no está implementada; el pedido era solo la hoja                                                    |

## 4 · TimeSetRow y DurationPicker (G2, variante A)

![Sheet](g2-b-sheet.png) ![Pendiente](t-b-pending3.png) ![Corriendo](t-c-running.png) ![Terminada](t-d-done1.png)

| Diferencia                                                                                                        | Tipo                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Corriendo: "OBJETIVO 0:30" (G2: "EN SERIE · OBJETIVO 0:45")                                                       | **Error, arreglado** (y test `timedSets` actualizado) |
| Corriendo: "Listo" sin el cuadrito de stop de G2                                                                  | **Error, arreglado** (ícono `stop`)                   |
| Encabezado de la tabla de tiempo sin "OK" sobre la columna de ▶ / ✓                                               | **Error, arreglado**                                  |
| Hoja de duración: "SERIES" y "TIEMPO" en línea, resumen "3 × 0:30" (G2: títulos arriba, "DURACIÓN DE CADA SERIE") | Justificada (orden de P07c compartido con reps)       |
| Con una serie corriendo, las siguientes siguen mostrando el ▶ apagado (G2 lo oculta)                              | Dudosa                                                |
| "ANTERIOR" muestra "—" (sin historial de Plancha en la captura)                                                   | Contenido de prueba, no un error                      |
| Barra de descanso: queda a ~28 pt del borde, como G2 (~30)                                                        | Correcta (B12 de la auditoría)                        |

## 5 · Pantallas de la auditoría de UI

![Diálogo](c-c-dialog.png) ![Elegir ejercicio](p8-b-vacio.png) ![Hoy vacío chico](extremo-hoy-vacio-375x667-scroll.png)

| Pantalla                             | Resultado                                                                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ConfirmDialog con nombre largo (P05) | Igual a P05: el título se parte en 2 líneas, los botones siguen a la vista. Botón con papelera: justificada. Dudosa: "Se borran sus 0 días" con una rutina vacía                                                                           |
| Toast en Entrenando                  | Debajo de la fila de título/⋯/Finalizar (`insets.top + 64`); tapa el título y las tarjetas de arriba unos 3 s, como G1                                                                                                                     |
| Elegir ejercicio (P08)               | Igual que P08 (buscador, chips, "Crear ejercicio", lista, "Agregar (n)"). Flecha en vez de "Cancelar": navegación de L5 (justificada). Fila seleccionada con tinte naranja en vez de fondo claro: dudosa (el artboard está sin renderizar) |
| Hoy vacío (P02, 375 × 667)           | Hace scroll y los botones y pasos quedan alcanzables (A2). En 393 × 852: ver `../regla-diseno/hoy-vacio.png`                                                                                                                               |

## Para mirar en el iPhone (no se ve en la vista web)

- Hojas nativas (GroupSheet, QuickAddSheet, Editar ejercicio): grabber, esquina superior y que el encabezado no quede
  pegado arriba; "Varios" y "Listo" a la derecha del encabezado.
- QuickAddSheet con el teclado abierto: buscador con borde naranja al enfocar, "Crear y agregar" arriba del teclado y la
  tarjeta "NUEVO · …" con scroll cuando los 14 chips no entran.
- Teclado de Entrenando / tiempo (barra "Siguiente / Listo") y que el toast no tape "Finalizar" ni ⋯ con la barra nativa.
- Burbuja de vidrio de iOS 26 en `headerRight` de Armar día ("Agrupar" + "Guardado") y del chevron.
- ActionMenu "⋯" del grupo anclado bajo el botón (Agregar al grupo / Desagrupar).
- Háptica al tildar y al agregar un reciente; animación de la serie corriendo (barra de progreso).
