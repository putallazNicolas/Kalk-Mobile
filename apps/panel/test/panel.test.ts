import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { panelCsp } from '../src/index';

const get = (path: string, init?: RequestInit) =>
  exports.default.fetch(new Request(`http://panel.test${path}`, init));

describe('panel Worker', () => {
  it('serves the app shell with a strict CSP and no cache', async () => {
    const res = await get('/');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("connect-src 'self' http://localhost:8787");
  });

  it('has no third-party script source and no unsafe script', () => {
    const csp = panelCsp('https://api.kalk.com.ar');
    const script = csp.split('; ').find((d) => d.startsWith('script-src')) ?? '';
    expect(script).toBe("script-src 'self'");
    expect(csp).not.toMatch(/https?:\/\/(?!api\.kalk\.com\.ar)/);
    expect(csp).toContain("connect-src 'self' https://api.kalk.com.ar");
  });

  it('sends an unknown route (the app router) to index.html', async () => {
    const res = await get('/alumnos/abc');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('answers HEAD and refuses writes', async () => {
    expect((await get('/', { method: 'HEAD' })).status).toBe(200);
    const post = await get('/', { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
  });
});
