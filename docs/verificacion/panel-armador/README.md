# Panel · armador (W4) — verificación contra el diseño

Artboards W4 (`design/W4*.dc.html`, a 1440 y 1024) contra la vista web de la app con datos parecidos (Fuerza 4 días: Piernas A, Torso A, Piernas B, Torso B). Cada imagen: arriba el diseño, abajo la app.

- `constructor-1440.png`, `panel-lateral-1440.png` (panel lateral abierto), `menu-dia-1440.png` (⋯ del día), `pegado-1440.png` (COPIADO + pegado con filas iluminadas), `lista-1440.png`, `constructor-1024.png`.

## Errores encontrados y arreglados en esta pasada

- El menú ⋯ del día quedaba tapado por la capa de «cerrar el menú» (no se podía hacer clic) y cortado a la izquierda: ahora la grilla va por encima de la capa y el menú ocupa el ancho de la columna.
- Con la grilla redibujándose, escribir justo después de Tab se perdía o se anexaba al valor viejo: se selecciona la celda entera al entrar y las ediciones se guardan en cola.
- Al abrir un ejercicio nuevo se abría el panel lateral y apretaba las columnas: ahora solo se abre al tocar el nombre.

- Ronda 1: celdas de 34 px de alto con anchos 36 / 58 / 52, filas con padding 8 y columnas con padding 10 (separación entre ejercicios 76 px, como la artboard); antes eran de 44 px y 90 px.
- Ronda 1: botón naranja «Asignar a alumnos» junto a «Duplicar rutina» (y en el ⋯ de la lista), con `AssignDialog`.
- Ronda 1: el contador «Programas» del menú lateral ahora cuenta las rutinas propias y se actualiza al crear, duplicar y archivar (`countersBus`).

## Diferencias justificadas (en `docs/DECISIONS.md`)

- Sin columna «N alumnos» (no hay un endpoint de alumnos por rutina).
- Columna «+ Día» al final y título editable (mayúsculas al leer).
- Título de la lista: usa el token `panelTitle` compartido con las otras pantallas del panel (el artboard lo dibuja un poco más grande); filas de 63 px contra 61.
- Datos de la lista: «4 días · 13 ejercicios»; la artboard trae además copias nombradas y «Sin asignar».
- El panel lateral de 360 px (descanso, nota, grupos) no está dibujado en las artboards: ver DECISIONS. Con él abierto la grilla se angosta y hace scroll horizontal.
- A 1024: 3 columnas con scroll horizontal, sin barra de atajos, menú lateral solo con íconos (igual que el diseño).

## Contenido extremo

Probado en tests: 6 días × 10 ejercicios, nombres de 40 caracteres, rutina vacía, un solo día.
