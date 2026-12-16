# Verificación `feat/panel-asignar` (AssignDialog)

El diseño no tiene tablero de esta ventana: `design/S13` la describe en texto («AssignDialog», ventana de 1040, pasos de P6,
tabla con un alumno por columna, punto naranja en lo que difiere, «-10%» en el encabezado, sin semana de inicio) y
`design/W6` solo muestra el paso de elegir alumnos. Se verificó contra ese texto y contra los tokens de `InviteDialog` (misma
tarjeta: radio 24, fondo `surfaceRaised`, borde `borderRaised`). Capturas de la vista web (`?coachdemo=coach` para tener el programa
«Fuerza 4 días»): `1440-*` y `1024-*`, pasos 1 programa, 2 alumnos (30 en la lista, 3 elegidos) y 3 ajuste (un cambio de peso y
«-10%» para otro alumno).

## Errores encontrados y arreglados

- La columna de ejercicios se iba con el scroll horizontal: ahora queda fija y las filas tienen alto fijo.
- Los nombres de ejercicio salían centrados: alineados a la izquierda.
- La vista previa tenía ids de alumno repetidos (sin dígitos) y un clic elegía 24: corregido en `previewClient`.

## Diferencias justificadas

- Cada alumno tiene tres columnas (Ser. / Reps / Kg) y no solo el peso (S13): la app también ajusta series y reps. Con 3 alumnos entran
  sin scroll; con más, la tabla se desplaza sin mover la columna de ejercicios.
- El texto de ayuda de la tabla queda debajo; con 4 días y varios alumnos la ventana se desplaza (alto máximo 92 %).
- A 1024 la ventana mide 1040 menos el margen (ocupa casi todo el ancho): el diseño no define otra medida.
- Los contadores y las filas del fondo son los del cliente de demostración (30 alumnos).
