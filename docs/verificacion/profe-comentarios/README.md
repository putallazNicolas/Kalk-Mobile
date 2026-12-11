# Verificación contra el diseño · Comentarios del profe (PR `feat/profe-comentarios`)

Artboards `design/P8-Comentarios` (alumno) y el texto de S12 `CommentComposer` (profe: **P8 no tiene artboard del composer**).
Cada imagen `p8-*`: diseño a la izquierda, app en la vista web (393 × 852, insets de iPhone 59 / 34; `-android` con
`?android=1`) a la derecha. Datos: `?coachdemo=student` (3 entrenos de Lucía, dos con comentario) y `?coach=lista` para el
detalle del profe; el composer suelto en `/demo-comentarios?kb=291` (solo web).

| Artboard                                | Imagen                                                    |
| --------------------------------------- | --------------------------------------------------------- |
| P8 · Hoy · «Lucía comentó»              | `p8-0-hoy-iphone`, `p8-0-hoy-android`                     |
| P8 · En el entreno                      | `p8-1-en-el-entreno-iphone`, `-android`                   |
| P8 · Comentario largo                   | `p8-2-comentario-largo-iphone`, `-android`                |
| P8 · Resumen · al terminar              | `p8-3-resumen-iphone`, `-android`                         |
| S12 · detalle del profe con comentarios | `p8-coach-detalle-*` (sin artboard), `p8-coach-teclado-*` |
| S12 · composer (texto)                  | `s12-composer-{cerrado,largo-teclado,offline}-*`          |

## Diferencias

Errores arreglados: el composer web crecía solo hasta 5 líneas con una (el padding se contaba dos veces); el composer
no estaba en la pantalla del profe (ahora está, entre el encabezado y las series).

Justificadas:

- Cabecera: la artboard del detalle dice «LUN 8 DIC · 58 MIN» con flecha en círculo; la app usa la pantalla de Resumen de
  siempre («ENTRENAMIENTO TERMINADO», fecha larga, flecha sin círculo). El bloque de comentarios (etiqueta, tarjeta, avatar
  36, «Nuevo», borde naranja 50 %, texto 15) coincide.
- Las series del entreno son un recuadro gris en la artboard («como en N3»); la app muestra las reales (0:00 de duración
  porque el demo termina al instante).
- Hoy: el dato de la fila (volumen, duración) es el del demo; el punto y «Lucía comentó» coinciden. En la app arriba hay
  tarjetas de «Programa nuevo» del demo de alumno, por eso la captura está desplazada.
- La barra de estado y el home indicator de la artboard no se dibujan en la vista web (los pone el teléfono).
- Composer: sin artboard, se siguió el texto de S12 (barra fija, 5 líneas, botón de 44, 1.000 caracteres). En la captura con
  teclado, la franja vacía de abajo es el lugar del teclado (la vista web no lo dibuja).
- Web: el campo crece pero no se achica al borrar (ver DECISIONS).
- No hay «editar»: ni S12 ni P8 lo dibujan (DECISIONS).
