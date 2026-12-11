// "Próximamente" home, built from docs/web-proximamente.md. Own template and CSS: the privacy and 404
// pages keep their layout in pages.ts.

export interface HomeConfig {
  siteUrl: string;
  helloEmail: string;
  year: number;
}

export const HOME_CSP =
  "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'";

export const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600&family=Barlow:wght@400&display=swap';

export const LOCKUP = `<svg class="logo" role="img" aria-label="Kalk" xmlns="http://www.w3.org/2000/svg" width="928" height="800" viewBox="0 0 232 200">
<rect x="56" width="120" height="120" rx="26.88" fill="#1C1C1F"/><g transform="translate(56,0) scale(1.2) translate(-1,0)"><polygon points="26,24 38,24 38,44 58,24 74,24 46,52 38,60 38,76 26,76" fill="#F4F4F2"/><polygon points="48,54 77,76 58,76 40,62" fill="#FF5B1F"/></g><g transform="translate(0,148) scale(1)"><polygon points="0,0 12,0 12,20 32,0 48,0 20,28 12,36 12,52 0,52" fill="#F4F4F2"/><polygon points="22,30 51,52 32,52 14,38" fill="#F4F4F2"/><polygon points="64,52 82,0 98,0 116,52 102,52 90,17 78,52" fill="#F4F4F2"/><polygon points="130,0 142,0 142,40 166,40 166,52 130,52" fill="#F4F4F2"/><polygon points="180,0 192,0 192,20 212,0 228,0 200,28 192,36 192,52 180,52" fill="#F4F4F2"/><polygon points="202,30 231,52 212,52 194,38" fill="#F4F4F2"/></g>
</svg>`;

export const CSS = `
:root{color-scheme:dark;--bg:#0B0B0C;--fg:#F4F4F2;--muted:#9A9A9F;--accent:#FF5B1F}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;min-height:100svh;display:flex;flex-direction:column;background:var(--bg);color:var(--fg);font:400 17px/1.5 Barlow,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;animation:fade-in .4s ease-out both}
main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px}
.logo{display:block;width:200px;height:auto;margin:0 auto 40px}
.label{margin:0 0 12px;font:600 14px/1.2 "Barlow Condensed",system-ui,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--accent)}
h1{margin:0 0 20px;font:600 40px/1.05 "Barlow Condensed",system-ui,sans-serif;text-transform:uppercase}
.copy{max-width:30em;margin:0}
.copy+.copy{margin-top:12px}
.contact{margin:32px 0 0}
a{color:var(--fg)}
.contact a,footer a{display:inline-flex;align-items:center;min-height:44px}
.en{margin:12px 0 0;font-size:13px;color:var(--muted)}
footer{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0 8px;padding:0 24px 16px;font-size:13px;color:var(--muted)}
footer a{color:var(--muted)}
@keyframes fade-in{from{opacity:0}to{opacity:1}}
@media(max-width:600px){
.logo{width:160px}
h1{font-size:32px}
body{font-size:16px}
}
@media(prefers-reduced-motion:reduce){body{animation:none}}
`;

export function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function homePage({ siteUrl, helloEmail, year }: HomeConfig): string {
  const base = siteUrl.replace(/\/+$/, '');
  const url = escapeAttr(base);
  const email = escapeText(helloEmail);
  return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kalk · Registro de fuerza, sin papel</title>
<meta name="description" content="Kalk es la app para registrar y programar entrenamientos de fuerza. Próximamente.">
<meta property="og:title" content="Kalk · Registro de fuerza, sin papel">
<meta property="og:description" content="La app para registrar y programar entrenamientos de fuerza. Próximamente.">
<meta property="og:image" content="${url}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Logo de Kalk con el texto: Próximamente. Registro de fuerza, sin papel.">
<meta property="og:url" content="${url}/">
<meta property="og:locale" content="es_AR">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0B0B0C">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS_URL}">
<style>${CSS}</style>
</head>
<body>
<main>
${LOCKUP}
<p class="label">Próximamente</p>
<h1>Registro de fuerza, sin papel.</h1>
<p class="copy">Kalk es la app para registrar y programar entrenamientos de fuerza. Rápida en la sala, pensada para profes y sus alumnos.</p>
<p class="copy">Tildás cada serie en un segundo.</p>
<p class="copy">El profe arma el programa. El alumno lo tilda en la sala.</p>
<p class="contact">Escribinos:&nbsp;<a href="mailto:${escapeAttr(helloEmail)}">${email}</a></p>
<p class="en" lang="en">Strength training log. Coming soon.</p>
</main>
<footer>
<a href="/privacidad">Privacidad</a><span aria-hidden="true">·</span><span>© ${year} Kalk</span>
</footer>
</body>
</html>
`;
}
