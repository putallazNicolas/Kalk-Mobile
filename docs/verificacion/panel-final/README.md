# Panel web · verificación final (W1 a W6)

Rama `docs/panel-verificacion`. Todo con Chromium (Playwright) contra el export web, con los datos de la vista previa. Scripts: `tools/design-compare/w6.cjs` y `tools/design-compare/panel-sweep.cjs` (ver `tools/design-compare/README.md`).

## W6 de punta a punta, solo teclado: **OK**

`node tools/design-compare/w6.cjs <url> <carpeta>` (capturas en [`w6/`](w6/)):

1. Lista de Programas → foco en «Programa nuevo» + Enter → se escribe el nombre «Fuerza 4 días» y Enter (crea el primer día).
2. Por cada uno de los 4 días (Piernas A, Torso A, Piernas B, Torso B): nombre + Enter, «Agregar ejercicio» + Enter, se escribe el ejercicio y Enter elige el primero, y series, reps y kg con Tab/Tab/Enter (`4`, `8`, `60`). 2 ejercicios por día.
3. «Asignar a alumnos» (Enter): se eligen 3 alumnos con la barra espaciadora, «Siguiente», un ajuste por alumno (−10 % para el segundo: queda con 8 cambios), «Asignar a 3 alumnos» (Enter) → «Asignado».

Capturas: [lista](w6/01-lista.png), [título](w6/02-titulo.png), [días](w6/03-dia-1.png) [1..4](w6/06-dia-4.png), [rutina armada](w6/07-rutina-armada.png), [alumnos](w6/08-asignar-alumnos.png), [elegidos](w6/09-asignar-elegidos.png), [ajuste](w6/10-asignar-ajuste.png), [asignado](w6/11-asignado.png).

### Problemas encontrados en el recorrido (arreglados)

- **La barra espaciadora no marcaba alumnos en «Asignar a alumnos»**: el navegador solo «aprieta» un checkbox con Enter. `StudentRow` ahora también responde a Space (`AssignDialog.tsx`, con test).
- **La vista previa no tenía `assign`** y el último paso daba «Sin conexión». `previewClient.ts` ahora acepta la asignación (solo vista previa; no se guarda nada).

## Barrido con contenido extremo

30 alumnos, rutina de 6 días × 10 ejercicios con nombres de 40 caracteres, 3 alumnos con nombre largo en el ajuste y un comentario de ~480 caracteres. Chequeo automático (scroll horizontal de la página o elementos fuera de la ventana) + revisión de cada captura. El detalle está en [`barrido/resultado.json`](barrido/resultado.json).

| Pantalla                                                      | Ancho | Resultado             | Captura                                                                                |
| ------------------------------------------------------------- | ----- | --------------------- | -------------------------------------------------------------------------------------- |
| Armador, 6 días × 10 ejercicios, títulos largos               | 1440  | PROBLEMA: no se midió | [01-constructor-6x10-1440.png](barrido/01-constructor-6x10-1440.png)                   |
| Armador, 6 días × 10 ejercicios, títulos largos               | 1024  | PROBLEMA: no se midió | [02-constructor-6x10-1024.png](barrido/02-constructor-6x10-1024.png)                   |
| Armador con el panel lateral abierto                          | 1440  | PROBLEMA: no se midió | [03-constructor-panel-lateral-1440.png](barrido/03-constructor-panel-lateral-1440.png) |
| Armador con el panel lateral abierto                          | 1024  | PROBLEMA: no se midió | [04-constructor-panel-lateral-1024.png](barrido/04-constructor-panel-lateral-1024.png) |
| Armador, menú ⋯ del día                                       | 1440  | PROBLEMA: no se midió | [05-constructor-menu-dia-1440.png](barrido/05-constructor-menu-dia-1440.png)           |
| Armador, menú ⋯ del día                                       | 1024  | PROBLEMA: no se midió | [06-constructor-menu-dia-1024.png](barrido/06-constructor-menu-dia-1024.png)           |
| Asignar: paso «Alumnos» con 30 alumnos                        | 1440  | PROBLEMA: no se midió | [07-asignar-30-alumnos-1440.png](barrido/07-asignar-30-alumnos-1440.png)               |
| Asignar: paso «Alumnos» con 30 alumnos                        | 1024  | PROBLEMA: no se midió | [08-asignar-30-alumnos-1024.png](barrido/08-asignar-30-alumnos-1024.png)               |
| Asignar: ajuste con 6 × 10 y 3 alumnos (uno con nombre largo) | 1440  | PROBLEMA: no se midió | [09-asignar-ajuste-6x10-1440.png](barrido/09-asignar-ajuste-6x10-1440.png)             |
| Asignar: ajuste con 6 × 10 y 3 alumnos (uno con nombre largo) | 1024  | PROBLEMA: no se midió | [10-asignar-ajuste-6x10-1024.png](barrido/10-asignar-ajuste-6x10-1024.png)             |
| Programas (nombre de 40 caracteres)                           | 1440  | PROBLEMA: no se midió | [11-programas-lista-1440.png](barrido/11-programas-lista-1440.png)                     |
| Programas (nombre de 40 caracteres)                           | 1024  | PROBLEMA: no se midió | [12-programas-lista-1024.png](barrido/12-programas-lista-1024.png)                     |
| Alumnos, 30 filas                                             | 1440  | PROBLEMA: no se midió | [13-alumnos-30-1440.png](barrido/13-alumnos-30-1440.png)                               |
| Alumnos, 30 filas                                             | 1024  | PROBLEMA: no se midió | [14-alumnos-30-1024.png](barrido/14-alumnos-30-1024.png)                               |
| Ficha, alumna con nombre largo                                | 1440  | PROBLEMA: no se midió | [15-ficha-1440.png](barrido/15-ficha-1440.png)                                         |
| Ficha, alumna con nombre largo                                | 1024  | PROBLEMA: no se midió | [16-ficha-1024.png](barrido/16-ficha-1024.png)                                         |
| Ficha, escribiendo un comentario largo                        | 1440  | PROBLEMA: no se midió | [17-ficha-comentario-largo-1440.png](barrido/17-ficha-comentario-largo-1440.png)       |
| Ficha, escribiendo un comentario largo                        | 1024  | PROBLEMA: no se midió | [18-ficha-comentario-largo-1024.png](barrido/18-ficha-comentario-largo-1024.png)       |
| Ficha, comentario enviado                                     | 1440  | PROBLEMA: no se midió | [19-ficha-comentario-enviado-1440.png](barrido/19-ficha-comentario-enviado-1440.png)   |
| Ficha, comentario enviado                                     | 1024  | PROBLEMA: no se midió | [20-ficha-comentario-enviado-1024.png](barrido/20-ficha-comentario-enviado-1024.png)   |
| Invitaciones, 30                                              | 1440  | PROBLEMA: no se midió | [21-invitaciones-30-1440.png](barrido/21-invitaciones-30-1440.png)                     |
| Invitaciones, 30                                              | 1024  | PROBLEMA: no se midió | [22-invitaciones-30-1024.png](barrido/22-invitaciones-30-1024.png)                     |
| Diálogo «Invitar alumno»                                      | 1440  | PROBLEMA: no se midió | [23-invitar-dialogo-1440.png](barrido/23-invitar-dialogo-1440.png)                     |
| Diálogo «Invitar alumno»                                      | 1024  | PROBLEMA: no se midió | [24-invitar-dialogo-1024.png](barrido/24-invitar-dialogo-1024.png)                     |
| Alumnos sin conexión (cartel)                                 | 1440  | PROBLEMA: no se midió | [25-alumnos-sin-conexion-1440.png](barrido/25-alumnos-sin-conexion-1440.png)           |
| Alumnos sin conexión (cartel)                                 | 1024  | PROBLEMA: no se midió | [26-alumnos-sin-conexion-1024.png](barrido/26-alumnos-sin-conexion-1024.png)           |
| Login (W1)                                                    | 1440  | PROBLEMA: no se midió | [27-login-1440.png](barrido/27-login-1440.png)                                         |
| Login (W1)                                                    | 1024  | PROBLEMA: no se midió | [28-login-1024.png](barrido/28-login-1024.png)                                         |

Sin problemas de texto cortado ni desborde. Observaciones que no se corrigieron:

- Invitaciones a 1024: la tabla termina antes que la de Alumnos (ancho máximo de la página).
- Ficha: con el campo de comentario con foco, el navegador dibuja su anillo blanco pegado al texto (se dejó: es un indicador de foco).
- En la vista previa, el comentario enviado no aparece en la lista (el cliente de demostración no guarda); el campo se vacía como corresponde.
- Los atajos con ⌘ se verificaron con eventos de Playwright, no con un teclado real (ver abajo).

## Mirar en el navegador del dueño

Aquí solo hay Chromium; Safari y Firefox no se probaron. Con teclado real, en cada navegador:

- **Safari y Firefox**: abrir Alumnos, la ficha, Programas y el armador, mirando que la fuente (Barlow / Barlow Condensed), los anillos de foco y los scrolls horizontales del armador se vean como en Chrome.
- **`/`** enfoca la búsqueda en Alumnos y en Programas; con un campo con foco, `/` escribe una barra.
- **↑ ↓ Enter Esc** en el selector de ejercicios del armador y en las listas con búsqueda.
- **Tab / Shift+Tab / Enter / Shift+Enter** entre celdas del armador, también al pasar el último ejercicio de un día (lleva a «+ Ejercicio») y en la tabla de ajuste de «Asignar»; Tab no debe sacar el foco de la celda antes de guardar.
- **⌘C / ⌘V / ⌘D / ⌘Z** (Ctrl en Windows): copiar y pegar un ejercicio y un día entre días, duplicar día, deshacer; que ⌘Z dentro de una celda no deshaga el texto del campo del navegador.
- **F2** (renombrar día), **N** (ejercicio nuevo) y **⌫** (borrar el ejercicio elegido) fuera de un campo.
- **Ctrl+Enter** (⌘+Enter en Mac) envía el comentario en la ficha; Enter solo hace salto de línea.
- **Menús ⋯** (día, programa, ficha): clic afuera y Esc los cierran; el menú del día no queda tapado.
- **Barra espaciadora** sobre un alumno en «Asignar a alumnos».
- **Pegar con ⌘V** en campos de texto normales (título, nombre de día, nota fija) sigue pegando texto y no un ejercicio copiado.
- Ventana entre 1024 y 1279 px: menú lateral de íconos, 3 columnas en el armador, sin barra de atajos.
