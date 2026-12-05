# Rangos de reps dentro del campo (`fix/rango-reps`)

Artboards: `design/P03b-Entrenando.dc.html` (campo REPS 60 pt; "AMRAP" a 16 pt) y `design/S4-Notas-UX.dc.html`
("no numérico (AMRAP) se muestra a 16 pt"). App: vista web a 393 × 852 con insets de iPhone. Los valores se escribieron
en los campos (la web no arma rutinas con rango); el tamaño depende del texto que se ve, sea escrito o placeholder.
Izquierda: diseño. Derecha: app.

| Imagen                                | Caso                                                   |
| ------------------------------------- | ------------------------------------------------------ |
| `01-filas-8-10-15-12-15-amrap-12.png` | Filas normales: 8, 10-15, 12-15, AMRAP y 12 (2 cifras) |
| `02-fila-con-foco-10-15.png`          | Fila con foco (campo con borde naranja): 10-15         |
| `03-panel-10-15.png`                  | Panel de carga de GroupTable: 10-15                    |
| `04-panel-amrap.png`                  | Panel: AMRAP                                           |
| `05-panel-12.png`                     | Panel: 12 escrito (tamaño grande)                      |

## Arreglo

`lib/repsFit.ts`: un número de hasta 4 cifras conserva el tamaño grande (25 pt); un rango ("10-15", "8-12", "12-15") o una
palabra ("AMRAP") pasa a `inputType.numMInputSmall` (16 pt, el tamaño de S4). Vale para SetRow y el panel de GroupTable. Sin
`adjustsFontSizeToFit`. Test: `src/test/repsFit.test.tsx`.

## Diferencias

- Error corregido: "10-15", "8-12" y "12-15" se dibujaban a 25 pt en 60 pt de ancho y se salían del campo; ahora entran con aire a los lados.
- Justificada: S4 pide 16 pt solo para lo no numérico; acá los rangos también lo usan (con 60 pt de campo no entran a 25 pt), y lo escrito sigue la misma regla que el placeholder para que no cambie de tamaño al escribir.
- Contenido (rutina vs. entreno libre) distinto: datos, no UI.

## Mirar en el iPhone

1. Rutina con 8-12, 10-15 y AMRAP planificados: placeholders dentro del campo, en la fila normal y en la fila con foco.
2. Escribir "10-15" y "12": rango a 16 pt, número a 25 pt, sin saltos de altura de la fila.
3. Panel de carga de una superserie con esos rangos.
