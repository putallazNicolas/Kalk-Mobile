# Accesorios en Perfil (AC1)

Artboard `design/AC1-Perfil.dc.html` (teléfonos 0, 1 y 2) contra la vista web a 393 × 852.
La app se capturó con la sección «ACCESORIOS» arriba (el Perfil real tiene más cosas antes).

| Imagen             | Caso                                                        |
| ------------------ | ----------------------------------------------------------- |
| `1-apagado.png`    | Switch apagado (por defecto): no se ve nada más             |
| `2-prendido-0.png` | Prendido, 0 elegidos                                        |
| `3-prendido-4.png` | Prendido, 4 elegidos                                        |
| `4-crear.png`      | Hoja «Crear accesorio» con «Banda elástica»                 |
| `5-nombre-14.png`  | «Banda elástica» (14 letras) creado: entra tildado y entero |
| `6-repetido.png`   | «STRAPS» rechazado por repetido, con el error en la hoja    |

## Diferencias

| Diferencia                                                                                                                | Veredicto                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Sección propia «ACCESORIOS» debajo de «DESCANSO» en vez de una tarjeta «ENTRENAMIENTO» compartida                         | Justificada (`docs/DECISIONS.md`): el Perfil real ya tiene la sección Descanso. |
| Apagado no muestra la nota «Apagado, no aparece en ningún lado…»                                                          | Justificada (`docs/DECISIONS.md`): es nota de diseño.                           |
| Nombres en Barlow 700 (la artboard usa 600)                                                                               | Justificada: mismo estilo que «Temporizador de descanso» (`bodyStrong`).        |
| Casilleros, contador, tipo a la derecha, opacidad 0,55 de los no tildados, «Crear accesorio», nota                        | Sin diferencias visibles.                                                       |
| Error de nombre repetido en rojo en lugar de la ayuda (la artboard no lo dibuja)                                          | Justificada (`docs/DECISIONS.md`).                                              |
| En la web la hoja ocupa toda la pantalla y el título queda bajo la barra de estado; anillo de foco amarillo del navegador | Justificada: la vista web no simula la hoja nativa (igual que las otras hojas). |
| La artboard deja ver la barra de pestañas sobre el botón «Crear»                                                          | Justificada: la hoja modal tapa las pestañas; el botón queda entero.            |

## Mirar en el iPhone

- La hoja nativa (page sheet): grabber, título «CREAR ACCESORIO» debajo del borde, y que el botón «Crear» suba con el teclado.
- Que al cerrar la hoja la lista de Perfil se recargue con el accesorio nuevo tildado.
