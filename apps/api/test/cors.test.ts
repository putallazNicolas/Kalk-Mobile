import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const PANEL = 'http://localhost:8081';
const call = (path: string, init: RequestInit) =>
  exports.default.fetch(new Request(`http://api.test${path}`, init));

describe('CORS', () => {
  it('lets the panel origin read responses', async () => {
    const res = await call('/health', { headers: { Origin: PANEL } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PANEL);
    expect(res.headers.get('Vary')).toContain('Origin');
    // Bearer tokens, not cookies: credentials mode is not needed.
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
  });

  it('answers the preflight for the panel with methods, headers and a max age', async () => {
    const res = await call('/sync/pull', {
      method: 'OPTIONS',
      headers: {
        Origin: PANEL,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, content-type',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PANEL);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(res.headers.get('Access-Control-Max-Age')).toBe('600');
  });

  it('gives any other origin no CORS headers, on responses and on the preflight', async () => {
    for (const origin of ['https://evil.example', 'http://localhost:8082', 'null']) {
      const res = await call('/health', { headers: { Origin: origin } });
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
      const pre = await call('/health', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
      });
      expect(pre.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(pre.headers.get('Access-Control-Allow-Methods')).toBeNull();
    }
  });

  it('does nothing without an Origin (native apps)', async () => {
    const res = await call('/health', {});
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
