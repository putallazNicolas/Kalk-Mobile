# Verificación contra el diseño: lista de alumnos del panel (`feat/panel-alumnos`)

Artboard `W2-Mis-alumnos` (`design/W2-Mis-alumnos.dc.html`): «Alumnos» 1440 × 900, «Invitar» 1440 × 900 y «Tablet» 1024 × 768, los tres con
una barra de navegador falsa de 40 px que se recorta. Arriba el diseño, abajo la app en la vista web (`?coach=muchos`: 30 alumnos,
un nombre largo, programas distintos, nuevos, inactivos y sin programa; `tools/design-compare/compare.cjs shot` y `deskside`).

| Imagen             | Qué muestra                                                          |
| ------------------ | -------------------------------------------------------------------- |
| `alumnos-1440.png` | Lista a 1440 × 860: números de la semana, chips, buscador, tabla     |
| `alumnos-1024.png` | Tablet 1024 × 728: barra de íconos, sin los tres números ni «Estado» |
| `invitar-1440.png` | Diálogo de invitar con el código ya generado                         |

## Errores encontrados y arreglados

- La tabla crecía y movía la página: ahora la tabla scrollea por dentro y encabezado, números, filtros y nota quedan fijos.
- Nombre pegado al avatar (8 px antes que el diseño): la celda del avatar mide 40 (36 en tablet).
- Etiquetas de «Estado» a ancho de contenido: en el diseño ocupan toda la columna.
- Buscador a 1024: el campo se desbordaba y tapaba la tecla «/»; ahora `minWidth: 0` y letra de 15.
- Texto de ayuda del diálogo: faltaba «En la compu no hay hoja de compartir: …».

## Diferencias justificadas

- «Entrenos sin mirar»: dice «que todavía no abriste» y no «desde tu último comentario» (cuenta entrenos sin abrir, no comentarios; DECISIONS).
- Botones («Asignar programa», «Invitar alumno»): usan el `Button` del sistema (radio 10 y ancho ligeramente distinto al 12 del diseño).
- Datos: el diseño muestra 12 alumnos y la app 30; con nombres compartidos («Alumno número N») el nombre de «Sin entrenar» repite «Alumno».
- Barra lateral: la tarjeta de perfil muestra «Profe» y «·» porque la demo no tiene perfil; con uno real muestra nombre e iniciales.
- Contador de Programas: 0 hasta que lleguen los programas del profe (cuenta las rutinas locales).
- Estado vacío: un texto simple; la pantalla W5 llega en otro PR.

## Pendiente de mirar en el navegador real

- Atajos: `/` enfoca el buscador, ↑ ↓ Home End mueven la fila, Enter abre, Esc limpia (las pruebas simulan el evento; no se ve en una captura).
- El menú «Programa» (abre hacia abajo sobre la tabla).
