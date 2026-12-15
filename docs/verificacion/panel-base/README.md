# Verificación contra el diseño: panel base (`feat/panel-base`)

Artboard `W1-Entrar` (`design/W1-Entrar.dc.html`): 1440 × 900 (paso del email) y 1024 × 768 (paso del código), los dos con una
barra de navegador falsa de 40 px arriba que se recorta para comparar (contenido de 1440 × 860 y 1024 × 728). Arriba el
diseño, abajo la app en la vista web a ese mismo tamaño (`tools/design-compare/compare.cjs shot` y `deskside`).

| Imagen               | Qué muestra                                                                    |
| -------------------- | ------------------------------------------------------------------------------ |
| `w1-1440.png`        | W1, paso del email, 1440 × 860                                                 |
| `w1-1024.png`        | W1, mismo paso a 1024 × 728 (el diseño muestra ahí el paso del código)         |
| `w1-codigo-1024.png` | W1, paso del código a 1024 × 728 (email tipeado y «482»; API simulada)         |
| `shell-1440.png`     | Panel con sesión, sidebar de 248 (placeholder de Alumnos; sin artboard propio) |
| `shell-1024.png`     | Panel con sesión, sidebar de 72 solo íconos                                    |

La sidebar se mide contra las especificaciones de `W2-Mis-alumnos` (ancho 248, ítem de 44, barra naranja de 3 × 24, tarjeta de
perfil): el contenido de cada pantalla llega en los PR siguientes.

## Errores encontrados y arreglados

- Panel del formulario a 1024: la app lo dejaba en 520 y el titular pasaba a 3 líneas; ahora `maxWidth: 45 %` (460 de 1024).
- Titular a 1024: el diseño lo baja a 68 (en 2 líneas); token nuevo `panelHeroCompact`.
- La barra de pestañas del teléfono aparecía abajo del panel: `(tabs)/_layout` no la dibuja en modo panel.
- Hint del código: faltaba «Al completar la sexta, entra.» y las teclas iban pegadas («Ctrl V»); ahora cada tecla es una pieza.
- Brillo naranja: el degradé cubría toda la mitad izquierda; ahora se desvanece a la mitad, como el radial del diseño.

## Diferencias justificadas

- Brillo del fondo: el diseño usa `radial-gradient(rgba(255,91,31,.18))`; la app, un degradé lineal con el token
  `accentMuted` (.12): el tema no admite colores sueltos y React Native no tiene degradado radial en Expo Go.
- Campo del email: el diseño lo muestra con un email escrito; la app, vacío con el placeholder (mismo borde naranja del foco).
- «Reenviar en 0:59» vs 0:42: es el contador real (la imagen no se toma en el mismo segundo).
- Texto del botón «Mandar código»: 16 en la app (`AuthButton` compartido con el teléfono) contra 15 del diseño.
- Casillas del código ~2 px más angostas que el diseño: se reparten el ancho del formulario (`CodeInput` compartido).

## Pendiente de mirar en el navegador real

- Pegar el código con Ctrl V / ⌘ V (las pruebas lo cubren; no se puede ver en una captura).
- Tipografías y foco con el teclado en Safari y Firefox.
