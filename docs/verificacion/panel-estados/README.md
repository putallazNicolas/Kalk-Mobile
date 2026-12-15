# Verificación `feat/panel-estados` (W5 y W-1a)

Arriba el diseño (`design/W5-Estados.dc.html`, tablero a 1440 × 860 sin la barra falsa), abajo la app en la vista web con
`tools/design-compare` (`?guest=0&account=1&coach=…`, `&offline=1`, `expired=1`). A 1024 el diseño no tiene tablero:
las capturas `*-1024-app.png` son solo de la app (barra lateral de 72, cartel y ventana siguen igual).

| Captura            | Estado                   |
| ------------------ | ------------------------ |
| `offline-1440.png` | Sin conexión             |
| `sesion-1440.png`  | Sesión vencida           |
| `vacio-1440.png`   | Profe sin alumnos        |
| `alumno-1440.png`  | Un alumno entra al panel |

## Errores encontrados y arreglados

- Cartel sin conexión: ícono de triángulo en vez de la nube tachada, «Sin conexión.» en amarillo (es blanco) y texto de 15 (es 14): corregido.
- Ventana de sesión: texto de 17 en vez de 15: corregido. Vacío de alumnos: texto de 17 en vez de 16 y botones de 52 en vez de 48: corregido.
- Alumno: botón «Soy profe» en naranja y cortado («alumn…»), sin el brillo naranja de fondo, etiqueta del QR en dos líneas: corregido.

## Diferencias justificadas

- El vacío de alumnos vive en `StudentsPage` (W2): mantiene la fecha de la semana arriba del título (el diseño no la muestra) y el bloque queda bajo el título, no centrado en toda la altura; sin los botones del encabezado para no repetirlos.
- Los contadores y la lista de «Sin conexión» son los del cliente de demostración (30 alumnos), no los 12 del tablero.
- El campo de mail de la ventana es el `EmailField` de la app (56, fondo `surface`), no el de 52 del diseño; en la captura está vacío porque la vista previa no tiene sesión guardada (con sesión el mail aparece ya puesto y no se puede editar).
- Los contadores de la barra (30 / 0 / 3) son los del cliente de demostración, no los del tablero (12 / 5 / 2).
- El QR del diseño es un marcador con la palabra «QR»; acá es el código real del sitio (120 × 120, módulos en `background` sobre `textPrimary`).
- El borde del cartel usa `recordBorderFaint` (.33) y el fondo `recordMuted` (.16), los tokens más cercanos a .35 / .12.
- El brillo del fondo de W-1a es un degradado lineal `accentMuted` (.12), no el radial a .14 (mismo criterio que W1).
- Mirar en el iPhone: nada (todo esto es solo web).
