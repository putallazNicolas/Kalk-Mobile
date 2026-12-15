# Verificación: superserie agrupada (`fix/superseries-agrupado`)

Artboard: `design/SS2-Entrenando.dc.html` vista (c) planilla · circuito de 4 (teléfono 7 de `compare.cjs list`);
también S8 §3 y SS3. App: vista web con insets de iPhone (59/34), armada por la UI: Entreno libre → «Elegir varios
ejercicios» → «Agrupar con…». Izquierda: diseño. Derecha: app. El arreglo no cambia ningún estilo: se mira que el
grupo se dibuje entero y igual que antes.

| Imagen                              | Caso                                        |
| ----------------------------------- | ------------------------------------------- |
| `01-circuito-3-iphone-393.png`      | Circuito de 3 armado desde la UI, 393 px    |
| `02-circuito-3-360.png`             | Lo mismo a 360 px                           |
| `03-6-ejercicios-6-vueltas-393.png` | 6 ejercicios en un grupo, 6 vueltas, 393 px |
| `04-6-ejercicios-6-vueltas-360.png` | Lo mismo a 360 px                           |

## Diferencias

Errores: ninguna de estilo (la planilla ya se corrigió en `grouptable-ancho`). El error era de datos: la pantalla
podía dibujar un ejercicio fuera del grupo que los datos ya tenían agrupado (ver DECISIONS y `groupConsistency.test.tsx`).

Justificadas:

- La artboard muestra un entreno a mitad (2.ª vuelta, descanso, otras cards); las capturas son el grupo recién armado
  (vuelta 1, sin barra de descanso). Misma card, mismas columnas, mismo panel «AHORA».
- Con 6 ejercicios la card queda más alta que la pantalla: la captura sale con el scroll que la app hace para dejar el
  panel de carga a la vista (el título de la card queda cortado arriba; en el teléfono se ve al subir).
- A 360 px y con nombres largos la columna de nombres parte la palabra («Abdominal es crunch», 2 líneas y «…»): regla
  ya documentada en `docs/verificacion/grouptable-ancho/README.md`.
- Entreno libre en vez de FULLBODY A: la app titula así a los entrenos sin rutina.
