// Server-rendered pages: plain strings, inline CSS, no scripts, no images, no external resources.

/** Date of the last change to the policy text (ISO). Bump it when the text changes. */
export const POLICY_UPDATED = '2026-12-10';

const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1a1a1a;--muted:#5c5c5c;--accent:#0a58ca}
@media(prefers-color-scheme:dark){:root{--bg:#121212;--fg:#ececec;--muted:#a3a3a3;--accent:#7db3ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:1rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:42rem;margin:0 auto;padding:1.5rem 1rem 3rem}
h1{font-size:1.75rem;line-height:1.25;margin:0 0 .25rem}
h2{font-size:1.2rem;margin:2rem 0 .5rem}
p,ul{margin:.5rem 0}
li{margin:.25rem 0}
a{color:var(--accent)}
.muted{color:var(--muted);font-size:.9rem}
nav{margin-top:2rem}
`;

type Lang = 'es' | 'en';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(lang: Lang, title: string, body: string): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}

export function homePage(): string {
  return layout(
    'es',
    'Kalk',
    `<h1>Kalk</h1>
<p>Registrá tus entrenamientos de gimnasio. / Log your gym workouts.</p>
<nav>
<p><a href="/privacidad">Política de privacidad</a> (español)</p>
<p><a href="/privacy">Privacy policy</a> (English)</p>
</nav>`,
  );
}

export function notFoundPage(): string {
  return layout(
    'es',
    'Kalk - 404',
    `<h1>404</h1>
<p>No encontramos esta página. / Page not found.</p>
<nav><p><a href="/">Kalk</a></p></nav>`,
  );
}

export function privacyEs(contactEmail: string): string {
  const email = escapeHtml(contactEmail);
  return layout(
    'es',
    'Kalk - Política de privacidad',
    `<h1>Política de privacidad de Kalk</h1>
<p class="muted">Última actualización: ${POLICY_UPDATED}</p>

<h2>Qué guarda Kalk</h2>
<p>Si no creás una cuenta, tus datos quedan solo en tu teléfono y nunca se envían al servidor.</p>
<p>Si creás una cuenta, guardamos:</p>
<ul>
<li>tu email;</li>
<li>tus entrenamientos, rutinas, notas y accesorios (ajustes de equipos);</li>
<li>datos técnicos mínimos: un identificador de dispositivo, tokens de sesión y las fechas de sincronización.</li>
</ul>

<h2>Para qué</h2>
<ul>
<li>Para iniciar sesión con un código de 6 dígitos que te llega por email.</li>
<li>Para mantener una copia de seguridad de tu entrenamiento entre teléfonos.</li>
</ul>

<h2>Dónde</h2>
<p>En Cloudflare: los servidores y la base de datos (Cloudflare D1). El email con el código de acceso se envía a través de Cloudflare Email.</p>
<ul>
<li>La conexión va cifrada (HTTPS) y Cloudflare guarda la base de datos cifrada.</li>
<li>Para que el servicio funcione, Cloudflare procesa datos de conexión, como tu dirección IP. Kalk no los usa para nada más, y esos registros del servidor se borran solos en unos pocos días.</li>
</ul>

<h2>Qué no hacemos</h2>
<ul>
<li>No vendemos tus datos ni los compartimos con nadie, salvo con Cloudflare, que aloja el servicio.</li>
<li>No mostramos publicidad.</li>
<li>No usamos rastreadores de terceros ni SDK de analítica.</li>
</ul>

<h2>Cómo borrar tus datos</h2>
<p>Desde la app: Perfil → Cuenta → Borrar cuenta. Eso elimina al instante tu cuenta y todo lo que está en el servidor. Las copias de recuperación automáticas de la base de datos de Cloudflare vencen solas en un plazo de 30 días. También podés escribirnos al email de contacto.</p>

<h2>Contacto</h2>
<p><a href="mailto:${email}">${email}</a></p>

<h2>Cambios en esta política</h2>
<p>Si la política cambia, te lo avisamos en la app.</p>

<nav><p><a href="/privacy" hreflang="en">Read this policy in English</a> · <a href="/">Kalk</a></p></nav>`,
  );
}

export function privacyEn(contactEmail: string): string {
  const email = escapeHtml(contactEmail);
  return layout(
    'en',
    'Kalk - Privacy policy',
    `<h1>Kalk privacy policy</h1>
<p class="muted">Last updated: ${POLICY_UPDATED}</p>

<h2>What Kalk stores</h2>
<p>If you do not create an account, your data stays only on your phone and is never sent to the server.</p>
<p>If you create an account, we store:</p>
<ul>
<li>your email;</li>
<li>your workouts, routines, notes and accessories (equipment settings);</li>
<li>minimal technical data: a device id, session tokens and the dates of sync.</li>
</ul>

<h2>Why</h2>
<ul>
<li>To sign you in with a 6-digit code sent by email.</li>
<li>To keep a backup of your training across phones.</li>
</ul>

<h2>Where</h2>
<p>On Cloudflare: the servers and the database (Cloudflare D1). The login email is sent through Cloudflare Email.</p>
<ul>
<li>The connection is encrypted (HTTPS) and Cloudflare stores the database encrypted at rest.</li>
<li>To run the service, Cloudflare processes connection data such as your IP address. Kalk does not use it for anything else, and those server logs delete themselves within a few days.</li>
</ul>

<h2>What we do not do</h2>
<ul>
<li>We do not sell your data or share it with anyone except Cloudflare, which hosts the service.</li>
<li>We show no ads.</li>
<li>We use no third-party trackers and no analytics SDK.</li>
</ul>

<h2>Deleting your data</h2>
<p>From the app: Perfil → Cuenta → Borrar cuenta (Profile → Account → Delete account). This deletes your account and everything on the server immediately. Cloudflare's automatic recovery copies of the database expire on their own within 30 days. You can also write to the contact email.</p>

<h2>Contact</h2>
<p><a href="mailto:${email}">${email}</a></p>

<h2>Changes to this policy</h2>
<p>If the policy changes, we will announce it in the app.</p>

<nav><p><a href="/privacidad" hreflang="es">Leer esta política en español</a> · <a href="/">Kalk</a></p></nav>`,
  );
}
