# Verificación contra el diseño: ficha del alumno (`feat/panel-ficha`)

Artboard `W3-Ficha` (`design/W3-Ficha.dc.html`): tres columnas a 1440 × 900 y tablet a 1024 × 768, con la barra de navegador falsa de
40 px arriba que se recorta para comparar (contenido de 1440 × 860 y 1024 × 728). Arriba el diseño, abajo la app en la vista web a
ese mismo tamaño (`tools/design-compare/compare.cjs shot` y `deskside`), con los datos de la demo `?coach=seguimiento&status=ok`
(Juan Pérez, mismos entrenos y comentario que la artboard).

| Imagen           | Qué muestra                                                 |
| ---------------- | ----------------------------------------------------------- |
| `ficha-1440.png` | Tres columnas 320 · flexible · 300, sidebar de 248          |
| `ficha-1024.png` | Dos columnas (lista 280 + entreno), pestañas, sidebar de 72 |

## Errores encontrados y arreglados

- La columna derecha salía de 540 en vez de 300: el `ScrollView` de React Native Web crece solo; ahora va dentro de una vista de
  ancho fijo.
- La celda del programa en la tira era 2,5 veces las otras (483 contra 360 del diseño): ahora 1,4 en los dos anchos.
- Nombres de ejercicio en 22: el diseño usa 18; token nuevo `panelExercise`.
- «102,5 kg × 4» se partía en dos líneas porque el texto «plan …» le quitaba lugar; ahora la serie no se parte y el plan se alinea
  a la derecha, como en el diseño.
- Las pestañas del tablet salían pegadas («EntrenosRutinasProgresoRécords»): el control tiene el ancho del diseño (362).

## Diferencias justificadas

- «Todos» (filtro desplegable de la lista de entrenos): el diseño no dice qué opciones tiene ni S13 las describe; no se dibuja un
  control que no hace nada. La lista trae todos los entrenos, también «Fuera del programa».
- Etiqueta «PR» amarilla en una fila: la lista de entrenos del servidor no trae qué récords rompió cada uno; se muestra en el
  gráfico de Progreso (y en la hoja del teléfono).
- Plan de la serie: «plan 100 kg × 5» (texto del teléfono, `WorkoutDiff`) contra «plan 100 × 5» del diseño.
- Progreso, Récords y Rutinas reusan los componentes del teléfono (`StudentProgress`, `StudentRecords`, `StudentRoutines`): el
  gráfico lleva su propia tarjeta con el selector de ejercicio y los récords van en una sola tarjeta con divisores en vez de filas
  sueltas; mismos datos y textos, a 300 de ancho.
- Avatar del comentario: iniciales de tu nombre de perfil; en la demo el perfil no tiene nombre y muestra «V» (de «Vos»).
- Número de la tira: «PRENSA 45° 190» (el mejor peso de la demo) contra «SENTADILLA 100» de la artboard.
- Entre 1280 y ~1360 el centro mide menos de 440 y los ejercicios pasan a una columna (con 1440 son dos, como el diseño).

## Pendiente de mirar en el navegador real

- ↑ ↓ para cambiar de entreno y Ctrl / ⌘ + Enter para enviar (las pruebas cubren la lógica; no se ve en una captura).
- Menú ⋯ («Quitar alumno») anclado arriba a la derecha: es una ventana flotante, se ve mejor en el navegador.
