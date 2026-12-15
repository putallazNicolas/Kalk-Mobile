# Verificación contra el diseño: V3 sin semanas (`fix/v3-sin-semanas`)

Artboards `P5-Ficha-alumno` (0, ficha) y `P1-Modo-profe` (1, «Soy profe»), 393 × 852 con insets de iPhone (59 / 34). App en
la vista web con `?coach=seguimiento` (programa de una semana, como el armador de hoy). La demo `?coachdemo=coach6`
(6 semanas) queda solo como demo; no se usa para verificar.

| Imagen        | Pantalla                                 |
| ------------- | ---------------------------------------- |
| `1-ficha.png` | Ficha del alumno, programa de una semana |
| `2-intro.png` | Intro del modo profe (texto del paso 2)  |

## Diferencias justificadas

- Ficha: sin «Semana 3 de 6 · ajustado para Juan» debajo del programa: en la V3 las rutinas son una semana que se repite
  (DECISIONS 2026-12-15). «SEMANA 3/4» de los números queda: es la semana calendario, no del programa.
- Intro: «Con el mismo armador de rutinas.» sin «, con semanas».
- Intro: la captura abre la ruta suelta, sin la hoja nativa ni el Perfil de fondo (la vista web no simula la hoja; ya está
  en la lista de «mirar en el iPhone»).
- Ficha: el botón «Cambiar» y los demás datos (ejercicio y racha) no cambian en este PR; vienen de `feat/profe-seguimiento`.
