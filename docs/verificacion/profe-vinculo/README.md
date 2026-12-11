# Verificación contra el diseño: modo profe y vínculo (`feat/profe-vinculo`)

Artboards: `P1-Modo-profe`, `P2-Invitar`, `P3-Aceptar` y `P9-Cortar-vinculo` («Mis profes»), a 393 × 852 con los insets
de iPhone (59 / 34). La app, en la vista web con `?coach=<caso>` (API simulada, solo en la vista web) y `?android=1`.
Casos de contenido extremo (30 invitaciones con nombres largos, sin señal, dos profes, vacío) están en los tests
(`src/test/coachFlows.test.tsx`) y se miraron en la vista web con `?coach=muchas|offline|dos|vacio`.

| Imagen                     | Pantalla                               |
| -------------------------- | -------------------------------------- |
| `1-perfil.png`             | Perfil: «PROFES» y «ENTRENAR A OTROS»  |
| `2-intro.png`              | `ProfeIntroSheet`                      |
| `3-alumnos-vacio.png`      | Alumnos vacío                          |
| `4-invitar.png`            | `InviteScreen` con el código generado  |
| `5-invitaciones.png`       | `InviteList` dentro de Alumnos         |
| `6-codigo.png`             | `CodeEntry`                            |
| `7-aceptar.png`            | `AcceptInvite`                         |
| `8-aceptar-otro-profe.png` | `AcceptInvite` con otro profe (banner) |
| `9-aceptar-sin-cuenta.png` | `AcceptInvite` sin cuenta              |
| `10-vencida.png`           | Invitación vencida                     |
| `11-mis-profes.png`        | Mis profes (dos profes)                |
| `12-android-codigo.png`    | `CodeEntry`, variante Android          |
| `13-android-tabs.png`      | Barra de 5 destinos de Android         |

## Errores que se corrigieron

- Título de `InviteScreen`, `CodeEntry` y Mis profes 8 pt más abajo que la artboard (espacio de más bajo la flecha).
- `AcceptInvite`: la flecha de volver no está en la artboard; el héroe arrancaba 33 pt más abajo; el texto de la
  lista de permisos era 14 y la artboard usa 15.
- Invitación vencida: el ícono arrancaba 59 pt más abajo.
- `InviteList`: el código y el estado van en la misma línea (la primera versión los apilaba), «Renovar» es un botón
  gris relleno, la píldora tiene esquinas de 7, «Sin nombre» va en blanco, «Nueva invitación» es un botón con borde
  gris (no naranja).
- `InviteScreen`: faltaban los íconos de compartir, link y copiar; la tarjeta del código lleva borde fuerte; el nombre
  que acompaña al código usa el ícono de alumnos y solo el nombre de pila («CÓDIGO PARA JUAN»).
- `ProfeIntroSheet`: los números de los pasos son círculos grises de 28 con el número blanco (eran naranjas).
- Alumnos vacío: título y botón («+» como ícono) con el peso y el espacio de la artboard.
- La vista web mostraba el borde de enfoque del navegador dentro del campo de `CodeEntry` (`outlineWidth: 0`; sigue
  apareciendo en la vista web porque react-native-web lo dibuja igual en el campo de email de A2; no existe en el
  iPhone ni en Android).

## Diferencias justificadas (también en `docs/DECISIONS.md`)

- **Perfil completo:** la artboard P1-0 es un Perfil rediseñado (grupos «ENTRENAMIENTO», filas de Cuenta con el email);
  este PR solo suma los grupos «PROFES» y «ENTRENAR A OTROS» al Perfil actual. «Mis profes» muestra los nombres cuando
  hay señal; sin eso, solo el título.
- **`ProfeIntroSheet`:** en el teléfono es una hoja nativa (esquinas, grabber, fondo atenuado); la vista web la dibuja a
  pantalla completa, por eso el título queda bajo la Dynamic Island. Va a «mirar en el iPhone».
- **`InviteScreen` antes de generar:** la artboard solo muestra el resultado. Antes hay un campo «Tu nombre» (solo la
  primera vez en el teléfono, `PUT /me/profile`), el campo del alumno con rótulo y «Generar código»; el código no se
  crea al abrir la pantalla porque el nombre forma parte de la invitación.
- **Botones «Copiar link / Copiar código»:** reutilizan `AuthButton` (56 pt, 17) y no el botón de 15 de la artboard.
- **Alumnos con invitaciones:** la artboard es la pantalla «INVITACIONES»; acá van dentro de la pestaña Alumnos, con
  los alumnos vinculados arriba (la lista completa con la semana llega en el PR siguiente), y por eso el título es
  ALUMNOS.
- **`CodeEntry`:** «Seguir» está desactivado hasta tener los cuatro caracteres (la artboard lo muestra activo con
  `KLK-48`). El hueco sobre el teclado es el de `KeyboardDock` (12 pt); no se pudo dibujar el teclado en la captura.
- **`AcceptInvite` sin cuenta:** `GET /invites/:code` pide sesión, así que no se conoce el nombre del profe: «Te invitan
  a entrenar» y «Si aceptás, tu profe puede». Además el subtítulo es «a entrenar en Kalk.» (sin «con ella»: no sabemos
  el género).
- **Vencida:** «Pedile a quien te invitó…» en lugar del nombre (el pedido: nada del profe cuando vence o no existe).
- **Mis profes:** sin «Dejar» (PR de cortar) y sin el programa en la segunda línea («Fuerza 4 días», llega con los
  programas asignados).
- **Android:** solo hay artboard de `CodeEntry` y de la barra; el resto de las pantallas nuevas usan la flecha sola y el
  título en la barra del `AuthScreen`. Las pantallas de las pestañas conservan su título grande de siempre (la artboard
  de Android lo dibuja en minúsculas).
- **Hoja de compartir:** es la nativa del sistema (WhatsApp); no se dibuja.
