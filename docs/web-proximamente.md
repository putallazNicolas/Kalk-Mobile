# kalk.com.ar · Página "próximamente"

_Versión 1.1 · 10 dic 2026 · De: marca y marketing · Para: el orquestador (vía coordinación)_

Contenido y dirección de la home de `kalk.com.ar` mientras no haya una landing. La construye el orquestador en el Worker `apps/site`. `/privacidad` no se toca.

**Reglas:** sin precios, sin fechas y sin nombrar competidores. El tono es el del brief: neutral y premium, claro y corto, con voseo. Seria y con oficio, nunca ruda. La dirección "Tiza y hierro" se descartó porque se sentía casi violenta.

### 1. Textos

Orden en pantalla, de arriba hacia abajo:

| Pieza           | Texto (castellano)                                                                                                            | Notas                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Logo            | Lockup vertical (ver §4)                                                                                                      | `role="img"`, `aria-label="Kalk"`                                                                |
| Etiqueta        | **PRÓXIMAMENTE**                                                                                                              |                                                                                                  |
| Título (`<h1>`) | **Registro de fuerza, sin papel.**                                                                                            | Es el subtítulo aprobado para las tiendas durante la beta. Así la web y la tienda dicen lo mismo |
| Qué es          | **Kalk es la app para registrar y programar entrenamientos de fuerza. Rápida en la sala, pensada para profes y sus alumnos.** | Cumple la regla de que "Kalk" aparezca también como texto                                        |
| Frase 1         | Tildás cada serie en un segundo.                                                                                              |                                                                                                  |
| Frase 2         | El profe arma el programa. El alumno lo tilda en la sala.                                                                     | Es la idea del posicionamiento, sin prometer fecha                                               |
| Contacto        | Escribinos: **hola@kalk.com.ar**                                                                                              | Link `mailto:hola@kalk.com.ar`. Aprobado por Nicolás (§3)                                        |
| Línea en inglés | _Strength training log. Coming soon._                                                                                         | §2                                                                                               |
| Pie             | Privacidad · © {año actual} Kalk                                                                                              | §6                                                                                               |

No sumar más frases. Si hace falta recortar, se va primero la frase 2.

### 2. Idioma

- **La página va en castellano** (`<html lang="es-AR">`).
- **Abajo va una sola línea secundaria en inglés:** _"Strength training log. Coming soon."_, con `lang="en"` en ese elemento. No hay selector de idioma ni versión en inglés.
- **Por qué:** la beta y el piloto son en Argentina, pero el brief pide que Kalk funcione en inglés desde el primer día. Una línea alcanza para que alguien de afuera entienda qué es, sin duplicar la página.

### 3. Contacto (decidido por Nicolás el 10 dic 2026)

- **Va un email de contacto, `hola@kalk.com.ar`,** como link `mailto:`. **No va lista de espera** por ahora.
- **Antes de publicar,** Nicolás configura Email Routing de Cloudflare para que `hola@kalk.com.ar` reenvíe a su Gmail. Es gratis y lo hace él: ningún agente lo configura.
- **Por qué:** le da un canal a quien quiera escribir (profes curiosos, el gimnasio, prensa) sin guardar datos de nadie. Una lista de espera obligaría a guardar emails de terceros y a revisar la política de privacidad.

### 4. Dirección visual

**Colores, tipografía y logo:** los de la app y de `branding/logo-b3-especificaciones.md`.

| Elemento                | Valor                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Fondo                   | `#0B0B0C`, de borde a borde. Sin degradés, sin texturas, sin polvo                             |
| Texto principal         | `#F4F4F2` (`textPrimary`)                                                                      |
| Texto secundario        | `textSecondary` del tema (S1). Si no está disponible, `#9A9A96`                                |
| Etiqueta "PRÓXIMAMENTE" | Naranja `#FF5B1F`. Es el único naranja de la página fuera del logo                             |
| Etiqueta                | Barlow Condensed 600, mayúsculas, 14 px, espaciado 0,2 em                                      |
| Título                  | Barlow Condensed 600, **mayúsculas**, 40 px en compu / 32 px en el teléfono, interlineado 1,05 |
| Texto                   | Barlow 400, 17 px / 16 px en el teléfono, interlineado 1,5, ancho máximo 30 em                 |
| Línea en inglés y pie   | Barlow 400, 13 px, texto secundario                                                            |
| Fuentes                 | Barlow Condensed (600) y Barlow (400) desde Google Fonts, con `display=swap`                   |

**Logo:** el **lockup vertical, color sobre oscuro**: baldosa `#1C1C1F` con la K hueso y el brazo naranja, y el wordmark KΛLK entero en hueso.

- Ancho: **200 px en compu y 160 px en el teléfono**. Así el wordmark mide unos 45 px y 36 px de alto, por encima del mínimo de 16 px.
- Va inline, tal cual, sin redibujarlo ni cambiarle colores. **"KALK" nunca se escribe con una tipografía.**
- Accesibilidad: `role="img"` y `aria-label="Kalk"`. El nombre aparece también como texto en la línea "Kalk es…".

SVG del lockup (pegar tal cual; se escala con `width`):

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="928" height="800" viewBox="0 0 232 200">
<rect x="56" width="120" height="120" rx="26.88" fill="#1C1C1F"/><g transform="translate(56,0) scale(1.2) translate(-1,0)"><polygon points="26,24 38,24 38,44 58,24 74,24 46,52 38,60 38,76 26,76" fill="#F4F4F2"/><polygon points="48,54 77,76 58,76 40,62" fill="#FF5B1F"/></g><g transform="translate(0,148) scale(1)"><polygon points="0,0 12,0 12,20 32,0 48,0 20,28 12,36 12,52 0,52" fill="#F4F4F2"/><polygon points="22,30 51,52 32,52 14,38" fill="#F4F4F2"/><polygon points="64,52 82,0 98,0 116,52 102,52 90,17 78,52" fill="#F4F4F2"/><polygon points="130,0 142,0 142,40 166,40 166,52 130,52" fill="#F4F4F2"/><polygon points="180,0 192,0 192,20 212,0 228,0 200,28 192,36 192,52 180,52" fill="#F4F4F2"/><polygon points="202,30 231,52 212,52 194,38" fill="#F4F4F2"/></g>
</svg>
```

**Composición:**

- Una sola columna, **centrada en horizontal y en vertical** en la pantalla (`min-height: 100svh`). El pie queda abajo de todo.
- Espaciado:
  - 40 px entre el logo y la etiqueta.
  - 12 px entre la etiqueta y el título.
  - 20 px entre el título y el texto.
  - 12 px entre las frases.
  - 32 px antes del contacto.
- Movimiento: como mucho, una aparición suave (opacidad, 400 ms). Nada si el usuario tiene activado `prefers-reduced-motion`.
- Siempre oscura, también con el sistema en modo claro.

**En el teléfono:**

- Margen lateral de 24 px y la misma columna centrada.
- Logo de 160 px y título de 32 px. Ningún texto pasa de una línea de 30 em.
- Nada queda tapado por la barra del navegador: usar `100svh`, no `100vh`.
- El link de contacto y el de privacidad tienen al menos 44 px de alto para tocarlos.

### 5. Para compartir el link

```html
<title>Kalk · Registro de fuerza, sin papel</title>
<meta
  name="description"
  content="Kalk es la app para registrar y programar entrenamientos de fuerza. Próximamente."
/>
<meta property="og:title" content="Kalk · Registro de fuerza, sin papel" />
<meta
  property="og:description"
  content="La app para registrar y programar entrenamientos de fuerza. Próximamente."
/>
<meta property="og:image" content="https://kalk.com.ar/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta
  property="og:image:alt"
  content="Logo de Kalk con el texto: Próximamente. Registro de fuerza, sin papel."
/>
<meta property="og:url" content="https://kalk.com.ar/" />
<meta property="og:locale" content="es_AR" />
<meta property="og:type" content="website" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#0B0B0C" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png" />
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png" />
```

**Imagen para compartir (`og-image.png`, 1200×630):**

- Fondo `#0B0B0C`.
- "PRÓXIMAMENTE" en naranja.
- El lockup horizontal.
- "REGISTRO DE FUERZA, SIN PAPEL" en hueso.
- `kalk.com.ar` en gris.

Todo va centrado, así WhatsApp e Instagram pueden recortarla al cuadrado sin cortar el logo. Sirve para WhatsApp, Instagram y X.

**Favicon:** sale del ícono de la app (baldosa `#0B0B0C` con la K). Si no llega el zip, se arma con este SVG:

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 100 100">
<rect width="100" height="100" rx="22.4" fill="#0B0B0C"/><g transform="translate(-1,0)"><polygon points="26,24 38,24 38,44 58,24 74,24 46,52 38,60 38,76 26,76" fill="#F4F4F2"/><polygon points="48,54 77,76 58,76 40,62" fill="#FF5B1F"/></g>
</svg>
```

### 6. Pie

`Privacidad` (link a `/privacidad`) · `© {año actual} Kalk`. Nada más: ni redes, ni otros links.

### 7. Qué no va

- Precios, planes, "gratis" y fechas ("en 2027", "en marzo").
- Nombres de competidores.
- Botones de tiendas: la app todavía no está publicada.
- Fotos de gente, mancuernas, músculos ni emojis.
- Formularios ni lista de espera: el único contacto es el `mailto:`.
