# Verificación contra el diseño · Cuenta y sincronización

Artboards `design/A5-Sincronizacion` y `design/A6-Perfil-Cuenta`. Cada imagen: diseño a la izquierda, la app en la vista
web (393 × 852, insets de iPhone 59 / 34; con `?android=1`, de Android 40 / 24) a la derecha. El estado de sync se
simula con `?status=ok|pendiente|sinSenal|error&n=<cambios>&backup=<ISO>` (solo vista web, `previewParams.web.ts`), la
sesión con una entrada en `localStorage` y la API interceptando `localhost:8787`.

| Teléfono del diseño                      | Imagen                                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| A5 · todo subido: no se ve nada          | `A5-0-iphone-todo-subido`                                                                     |
| A5 · pendiente, sin señal                | `A5-1-iphone-sin-senal`, `A5-1-android-sin-senal`                                             |
| A5 · error                               | `A5-2-iphone-error`, `A5-2-android-error`                                                     |
| A5 · error, al tocarlo                   | `A5-3-iphone-error-al-tocarlo`, `A5-3-android-error-al-tocarlo`                               |
| A5 · entrenando: nunca                   | sin imagen: lo cubre el test `syncIndicator.test.tsx` (Entrenando no lo monta; Hoy lo oculta) |
| A6 · Cuenta                              | `A6-0-iphone-cuenta`, `A6-0-android-cuenta`                                                   |
| A6 · email largo, error                  | `A6-1-iphone-email-largo-error`, `extremo-A6-android-email-largo-error`                       |
| A6 · cerrar sesión con cambios sin subir | `A6-2-iphone-cerrar-sesion-con-cambios`                                                       |
| A6 · Android, el mismo aviso             | `A6-3-android-cerrar-sesion`                                                                  |
| A6 · borrar cuenta                       | `A6-4-iphone-borrar-cuenta`, `A6-4-android-borrar-cuenta`                                     |
| A6 · borrada                             | `A6-5-iphone-cuenta-borrada`, `A6-5-android-cuenta-borrada`                                   |

Contenido extremo (solo app, `extremo-*`): 1 y 999 cambios pendientes en Hoy y en Cuenta (iPhone y Android), la hoja de
sync sin señal, cerrar sesión sin cambios, borrar con «borrar» en minúsculas, sin señal y con la sesión vencida,
Perfil con y sin cuenta.

## Diferencias

| #   | Diferencia                                                                                                                                                                                                                                                               | Tipo        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| 1   | Hoy detrás del indicador: la vista web arranca con la base vacía («Armá tu rutina») y el diseño dibuja «Piernas A» con entrenos. El indicador (18 pt, arriba a la derecha, a la altura del wordmark) coincide.                                                           | justificada |
| 2   | Avisos de cerrar sesión (A6 teléfonos 2 y 3): el diseño dibuja la alerta del sistema (iOS) y el diálogo Material (Android). En iPhone y Android la app usa `Alert.alert`, o sea lo mismo; la vista web no tiene alerta nativa y usa el diálogo propio (`ConfirmDialog`). | justificada |
| 3   | «Borrar tu cuenta» muestra «Tus 0 entrenos / Tus 0 rutinas» porque la base de la vista web está vacía; el diseño dice 142 y 4. Con datos el texto es «Tus N entrenos». Sin teclado de iOS dibujado (`?kb=291` deja el bloque liso, como en cuenta-base).                 | justificada |
| 4   | «Borrar mi cuenta» mide 56 pt (S11, `AuthButton`); el artboard dibuja 52. El botón va en el `KeyboardDock` (pegado al teclado), no 14 pt debajo del campo.                                                                                                               | justificada |
| 5   | Android: el diseño de A6 es de iPhone salvo el teléfono 3. La app muestra la barra con flecha y «Cuenta» (sin el título grande), como el teléfono 3; «Borrar cuenta» sigue la misma regla.                                                                               | justificada |
| 6   | Borde superior: 59 en la vista web contra 58 del diseño (todo baja 1 pt).                                                                                                                                                                                                | justificada |
| 7   | Última copia: «hoy, 02:55» contra «hoy, 13:42»; es la hora real de la captura.                                                                                                                                                                                           | justificada |
| 8   | «Kalk 0.2.0 · beta» en lugar de «Kalk 2.0 · beta»: la app muestra su versión real.                                                                                                                                                                                       | justificada |
| 9   | Export e import no aparecen en Cuenta (el dueño decidió mantenerlos fuera, por encima del artboard); siguen en Perfil detrás de `MOSTRAR_RESPALDO_ARCHIVO` (decisión del dueño).                                                                                         | justificada |

Errores encontrados y corregidos durante la comparación: título de Cuenta 10 pt más abajo (sobraban 8 pt de `topSpace`),
título grande duplicado en Android, borde rojo y bullets alineados arriba en la lista de «Borrar», íconos de estado con
el color del diseño, botón del aviso cortado («Cerrar ses…» en el diálogo web: ahora lo resuelve `Alert.alert`) y
mensaje de error tapando el campo de BORRAR (ahora el formulario hace scroll).

No quedan errores abiertos.
