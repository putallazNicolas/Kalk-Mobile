# Home "próximamente" (apps/site)

Capturas con `tools/site-preview/capture.cjs` contra `wrangler dev` local (fuentes de Google cargadas).
Archivos: `home-393x852.png`, `home-360x800.png`, `home-1440x900.png`, `home-393x852-reduced-motion.png`.

| Chequeo                                             | 393×852 | 360×800 | 1440×900 | 393 reduced-motion |
| --------------------------------------------------- | ------- | ------- | -------- | ------------------ |
| Sin scroll horizontal (`scrollWidth <= innerWidth`) | OK      | OK      | OK       | OK                 |
| Contenido centrado en horizontal (≤ 1 px)           | OK      | OK      | OK       | OK                 |
| Bloque centrado en vertical y pie abajo de todo     | OK      | OK      | OK       | OK                 |
| Link de contacto ≥ 44 px de alto                    | 44      | 44      | 44       | 44                 |
| Link Privacidad ≥ 44 px de alto                     | 44      | 44      | 44       | 44                 |
| Sin texto cortado ni solapado (vista)               | OK      | OK      | OK       | OK                 |
| Animación de aparición                              | fade-in | fade-in | fade-in  | none               |

Sin diferencias con `docs/web-proximamente.md`. La línea en inglés va en `lang="en"`; el año del pie se calcula en el servidor.

Fuentes: el entorno de la nube no llega a `fonts.googleapis.com`, así que las capturas cargan Barlow y Barlow Condensed
locales (de `@fontsource`, mismos archivos que sirve Google) con `FONTS_DIR` en `tools/site-preview/capture.cjs`. En
producción las sirve Google Fonts.
