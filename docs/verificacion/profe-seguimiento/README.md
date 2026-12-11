# Verificación contra el diseño: seguimiento de alumnos (`feat/profe-seguimiento`)

Artboards: `P4-Mis-alumnos` (0 lista, 2 treinta alumnos, 3 vacío) y `P5-Ficha-alumno` (0 ficha, 1 rutinas, 2 un entreno), a
393 × 852 con insets de iPhone (59 / 34). La app, en la vista web con `?coach=seguimiento|muchos|vacio` (API simulada, solo
en la vista web). Contenido extremo (30 alumnos con nombres largos, alumno que nunca entrenó, dos profes, entrenos fuera del
programa, página que falla) está en `src/test/coachFollowUp.test.tsx`.

| Imagen                  | Pantalla                                      |
| ----------------------- | --------------------------------------------- |
| `1-alumnos.png`         | Mis alumnos (6 alumnos, nombre largo, tags)   |
| `2-alumnos-30.png`      | 30 alumnos con buscador                       |
| `3-ficha.png`           | Ficha, pestaña Entrenos                       |
| `4-entreno.png`         | Entreno: qué cambió                           |
| `5-rutinas.png`         | Ficha, pestaña Rutinas                        |
| `6-alumnos-vacio.png`   | Sin alumnos                                   |
| `7-android-alumnos.png` | Alumnos en Android (referencia: tabs de P1)   |
| `8-android-ficha.png`   | Ficha en Android (sin artboard; vs. iPhone)   |
| `9-android-entreno.png` | Entreno en Android (sin artboard; vs. iPhone) |

## Errores que se corrigieron

- Botones «+» y «volver» eran cuadrados redondeados; la artboard los dibuja como círculo (`IconButton round`).
- Alumno que nunca entrenó mostraba el programa; la artboard dice «Todavía no entrenó · aceptó el lunes».
- Entreno salteado: mostraba «—»; la artboard muestra la serie tachada.
- «AGREGÓ» y «SALTEÓ» de la serie quedaban arriba de la fila; ahora centrados.
- «3 cambios» contaba dos veces una serie con peso y repes cambiados.
- Nota del día decía «Nota del día»; la artboard dice «Nota de Juan».
- Fila de entrenos: faltaba el ícono de comentario antes de la nota.
- Android: título en mayúsculas y botón «+» arriba; ahora «Alumnos» y el botón flotante «+ Invitar».

## Diferencias justificadas (anotadas en `docs/DECISIONS.md`)

- La fila dice «programa · hace 2 días» y no «Piernas A · hoy»: el servidor no manda el nombre del último entreno.
- Puntitos y «3/4» salen de la semana con más días del programa; 4 en vez de 3 en la fila de Ana es dato de la prueba.
- Series con unidad («100 kg × 5»), por la regla de `formatSet`.
- Sin «Cambiar», menú ⋯, etiqueta «PR», «rutina propia» ni campo «Comentar este entreno»: dependen de los PR de asignar,
  quitar y comentarios.
- «Alumno desde octubre» sin «ajustado para Juan» (no hay dato).
- El título de Android es más chico que en la artboard (no hay token de ese tamaño).
- «Semana 3 de 6» de la artboard depende de la asignación de prueba (aquí «Semana 1 de 6»).
- Los insets que se ven arriba en Android son los de la vista web del iPhone; en el teléfono los pone el sistema.
