# Verificación contra el diseño · Cuenta base

Artboards `design/A1-Bienvenida`, `A2-Email`, `A3-Codigo`, `A9-Privacidad`. Cada imagen: diseño a la izquierda, la
app en la vista web (393 × 852, insets de iPhone 59 / 34; con `?android=1`, de Android 40 / 24) a la derecha. Los
estados de la API se simularon interceptando las llamadas a `localhost:8787` (sin servidor: «sin señal» es real).
Las imágenes de Android se arman sin la barra de estado de iPhone de `compare.cjs side` (se dibujaría encima).

| Teléfono del diseño                                 | Imagen                                                                                                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 · iPhone hoy                                     | `A1-0-iphone-hoy.png`                                                                                                                                                |
| A1 · iPhone con Apple                               | no se dibuja: `appleSignIn = false` (decisión del dueño)                                                                                                             |
| A1 · Android con Apple                              | `A1-2-android.png` (sin Apple, por el flag)                                                                                                                          |
| A1 · desde la V1.1                                  | `A1-3-desde-v1.1.png`                                                                                                                                                |
| A2 · iPhone hoy / Android / email largo / sin señal | `A2-0-iphone`, `A2-2-android`, `A2-3-email-largo`, `A2-4-sin-senal`                                                                                                  |
| A2 · iPhone con Apple                               | no se dibuja: flag apagado                                                                                                                                           |
| A3 · 0 a 7                                          | `A3-0-iphone-teclado`, `A3-1-android-pegar`, `A3-2-verificando`, `A3-3-email-largo`, `A3-4-incorrecto`, `A3-5-vencido`, `A3-6-demasiados-intentos`, `A3-7-sin-senal` |
| A9                                                  | `A9-0-privacidad.png`                                                                                                                                                |

Contenido extremo (solo app, `extremo-*`): 1 y 1234 entrenos en A1, campo vacío y email de 66 caracteres en A2, sin
señal en A2 y A3 con teclado abierto, sin señal en Android, y el modo prueba de A3.

Medido contra el DOM del diseño: tamaños, posiciones y colores coinciden (el brillo de A1 coincide pixel a pixel).

## Diferencias

| #   | Diferencia                                                                                                                                                                                                                                | Tipo                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | A1 con Apple (iPhone y Android) y A2 con Apple no se pueden comparar: el botón está detrás de `appleSignIn = false`.                                                                                                                      | justificada (DECISIONS, «Cuenta base · flag»)                                |
| 2   | Borde superior: 59 en la vista web contra 58 del diseño (el diseño dibuja el iPhone con 58); todo el contenido de A1 y A2 baja 1 pt.                                                                                                      | justificada (insets de iPhone actuales, `PreviewInsets.web`)                 |
| 3   | Reloj: «Reenviar en 0:40 / 0:58» contra 0:42 y 0:31 del diseño; el reloj de la página se adelanta con `page.clock`, pero la imagen sale unos segundos antes o después.                                                                    | justificada (es un contador vivo)                                            |
| 4   | Teclado: bloque liso (`DevKeyboard`, `?kb=291`) en lugar del teclado de iOS/Android, y sin «Desde Mail», sin la tira «482913» de Gboard ni los 233 pt del diseño (el diseño ubica el botón para un teclado real de 291 pt: 12 pt arriba). | justificada (la vista web no tiene teclado; va a «mirar en el iPhone»)       |
| 5   | Email largo en A3: el diseño parte el email en cualquier letra desde la primera línea (`word-break`); la app lo baja entero a la segunda línea y recién ahí lo parte, como hace iOS.                                                      | justificada                                                                  |
| 6   | Email largo en A2: el diseño muestra el final con el campo enfocado; en la vista web el campo se desenfoca al mandar y muestra el principio y sin el anillo naranja. En native `submitBehavior="submit"` mantiene el foco.                | justificada (a mirar en el iPhone)                                           |
| 7   | A9: el diseño trae la nota «(expo-web-browser)» entre paréntesis: es una anotación para el desarrollo; la app dice solo «Se abre en el navegador de la app, en getkalk.app/privacidad.».                                                  | justificada                                                                  |
| 8   | Android: sin barra de estado ni cámara dibujadas; el teclado de Android (Gboard, ✓ azul) tampoco. Back de 48 pt y flecha, «Pegar» y paddings sí coinciden.                                                                                | justificada                                                                  |
| 9   | A3 «sin señal»: el diseño no muestra el teclado (se bajó al verificar); la app igual, y con teclado abierto queda `extremo-A3-sin-senal-teclado.png`.                                                                                     | sin diferencia                                                               |
| 10  | Botón de A2 y A9: 56 pt según S11; el artboard dibuja 52 (el botón y lo de abajo se corren 4 pt).                                                                                                                                         | justificada (S11 manda en las medidas; DECISIONS «Cuenta base · AuthButton») |

No quedan errores abiertos.
