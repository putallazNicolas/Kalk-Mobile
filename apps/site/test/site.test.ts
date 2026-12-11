import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const get = (path: string, init?: RequestInit) =>
  exports.default.fetch(`http://site.test${path}`, init);

describe('pages', () => {
  it.each([
    ['/privacidad', 'es'],
    ['/privacy', 'en'],
  ])('%s answers 200 in %s with the contact email from env', async (path, lang) => {
    const res = await get(path);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain(`<html lang="${lang}">`);
    expect(env.CONTACT_EMAIL).toBeTruthy();
    expect(body).toContain(`mailto:${env.CONTACT_EMAIL}`);
  });

  it('links the Spanish and English policies to each other', async () => {
    expect(await (await get('/privacidad')).text()).toContain('href="/privacy"');
    expect(await (await get('/privacy')).text()).toContain('href="/privacidad"');
  });

  it('answers 404 for unknown paths and 405 for other methods', async () => {
    const res = await get('/nope');
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('404');
    expect((await get('/privacy', { method: 'POST' })).status).toBe(405);
  });
});

const HOME_CSP =
  "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'";

describe('headers', () => {
  it('serves the home with its own CSP', async () => {
    const res = await get('/');
    expect(res.headers.get('content-security-policy')).toBe(HOME_CSP);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-type')).toContain('text/html');
  });

  it.each(['/privacidad', '/privacy', '/nope'])('%s is locked down', async (path) => {
    const res = await get(path);
    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'none'; style-src 'unsafe-inline'",
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(res.headers.get('content-type')).toContain('text/html');
  });
});

describe('content', () => {
  it.each(['/', '/privacidad', '/privacy', '/nope'])(
    '%s has no scripts, images or external resources',
    async (path) => {
      const body = await (await get(path)).text();
      expect(body).not.toContain('<script');
      expect(body).not.toContain('<img');
    },
  );

  it.each(['/privacidad', '/privacy', '/nope'])('%s has no external resources', async (path) => {
    const body = await (await get(path)).text();
    expect(body).not.toContain('http://');
    expect(body).not.toContain('https://');
  });
});

describe('home (próximamente)', () => {
  const metas = (url: string) => [
    '<title>Kalk · Registro de fuerza, sin papel</title>',
    '<meta name="description" content="Kalk es la app para registrar y programar entrenamientos de fuerza. Próximamente.">',
    '<meta property="og:title" content="Kalk · Registro de fuerza, sin papel">',
    '<meta property="og:description" content="La app para registrar y programar entrenamientos de fuerza. Próximamente.">',
    `<meta property="og:image" content="${url}/og-image.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Logo de Kalk con el texto: Próximamente. Registro de fuerza, sin papel.">',
    `<meta property="og:url" content="${url}/">`,
    '<meta property="og:locale" content="es_AR">',
    '<meta property="og:type" content="website">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="theme-color" content="#0B0B0C">',
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">',
  ];

  it('has every share tag, built from SITE_URL', async () => {
    const body = await (await get('/')).text();
    expect(body).toContain('<html lang="es-AR">');
    for (const tag of metas(env.SITE_URL)) expect(body).toContain(tag);
  });

  it('has the approved texts and nothing else', async () => {
    const body = await (await get('/')).text();
    expect(body).toContain('role="img" aria-label="Kalk"');
    expect(body).toContain('<h1>Registro de fuerza, sin papel.</h1>');
    expect(body).toContain('Próximamente</p>');
    expect(body).toContain('Tildás cada serie en un segundo.');
    expect(body).toContain('El profe arma el programa. El alumno lo tilda en la sala.');
    expect(body).toContain('<p class="en" lang="en">Strength training log. Coming soon.</p>');
    expect(body).toContain('href="/privacidad"');
    expect(body).not.toContain('<script');
  });

  it('links the contact email from HELLO_EMAIL', async () => {
    const body = await (await get('/')).text();
    expect(body).toContain(`<a href="mailto:${env.HELLO_EMAIL}">${env.HELLO_EMAIL}</a>`);
  });

  it('computes the footer year per request', async () => {
    const body = await (await get('/')).text();
    expect(body).toContain(`© ${new Date().getUTCFullYear()} Kalk`);
  });
});

// `exports.default.fetch` calls the Worker directly; in production the assets layer answers these paths
// first, so the tests read them through the ASSETS binding.
describe('static files', () => {
  it.each([
    ['/og-image.png', 'image/png'],
    ['/favicon.svg', 'image/svg+xml'],
    ['/favicon-48.png', 'image/png'],
    ['/apple-touch-icon-180.png', 'image/png'],
  ])('%s answers 200 as %s', async (path, type) => {
    const res = await env.ASSETS.fetch(`http://site.test${path}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain(type);
    await res.arrayBuffer();
  });
});
