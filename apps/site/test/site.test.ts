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

  it('serves a minimal home with links to both policies', async () => {
    const res = await get('/');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('<h1>Kalk</h1>');
    expect(body).toContain('href="/privacidad"');
    expect(body).toContain('href="/privacy"');
  });

  it('answers 404 for unknown paths and 405 for other methods', async () => {
    const res = await get('/nope');
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('404');
    expect((await get('/privacy', { method: 'POST' })).status).toBe(405);
  });
});

describe('headers', () => {
  it.each(['/', '/privacidad', '/privacy', '/nope'])('%s is locked down', async (path) => {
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
      expect(body).not.toContain('http://');
      expect(body).not.toContain('https://');
    },
  );
});
