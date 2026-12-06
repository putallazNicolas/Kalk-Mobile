import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('GET /health', () => {
  it('answers ok with the environment', async () => {
    const res = await exports.default.fetch('http://api.test/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, environment: 'development' });
  });
});

describe('D1 migrations', () => {
  it('create the V2 tables', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        'identities',
        'login_codes',
        'rate_limits',
        'sessions',
        'sync_rows',
        'users',
      ]),
    );
  });
});
