# Pistas de "deslizá para eliminar" (AC-5a)

Artboard `design/AC4-Pista-deslizar.dc.html` (teléfonos 0 y 1) contra la vista web a 393 × 852.
Imágenes: `entrenando.png`, `hoy.png`, `entrenando-nombre-largo.png` (nombre largo: "Extensión de tríceps sobre la cabeza").

## Diferencias

| Diferencia                                                                                                  | Veredicto                                               |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Datos de ejemplo distintos (Día 1, 1 serie hecha, sin PR)                                                   | Justificada: es contenido de prueba, no del componente. |
| En Hoy la artboard no dibuja la ✕; la app sí (S9 SwipeHint pide ✕ en los dos lugares)                       | Justificada, anotada en `docs/DECISIONS.md`.            |
| Ícono, texto (12,5 / 12 pt), colores y padding de la pista                                                  | Sin diferencias visibles.                               |
| Texto largo: la pista de Entrenando entra en una línea a 393 pt; en Hoy el texto se achica con `flexShrink` | Sin recortes.                                           |

## Mirar en el iPhone

- La animación SwipeTease (1,2 s después de entrar, fila 0 → −36 y vuelta con `springSoft`): no se puede capturar.
- Que el swipe real borre la pista con el dedo (la vista web no usa el gesto nativo).
