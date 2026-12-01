# Verificación · regla de diseño (`chore/regla-diseno`)

Esta PR no cambia pantallas: suma la regla, la herramienta (`tools/design-compare/`) y los insets de iPhone en la vista
web. La captura de prueba es Hoy vacío contra P02.

![Hoy vacío](hoy-vacio.png)

| Diferencia                                                                                | Tipo                                                               |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Arriba: "KALK" + "PRIMER PASO · ARMÁ TU RUTINA" en vez de la fecha + "BIENVENIDO"         | Justificada: Hoy opción 1 de `design/L5` (aprobada después de P02) |
| La card suma "Entreno libre, sin rutina" y "Importar datos" pasa a botón de texto         | Justificada: entreno libre de `design/F1` 2A                       |
| El contenido empieza debajo de la guía de 59 y la tab bar queda arriba del home indicator | Correcto: es lo que muestra la simulación de insets                |
