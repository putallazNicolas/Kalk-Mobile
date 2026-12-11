import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';
import { COPY_SCRIPT, copyScriptHash } from '../src/invite';

type Answer = { status: number; body?: unknown } | 'down' | 'hang';

interface Seen {
  url: string;
  ip: string | null;
}

/** A stand-in for an API service binding: answers what it is told and records what it was asked. */
function fakeApi(answer: Answer, seen: Seen[] = []): Fetcher {
  return {
    async fetch(input: RequestInfo | URL, init?: RequestInit) {
      seen.push({
        url: String(input),
        ip: new Headers(init?.headers).get('CF-Connecting-IP'),
      });
      if (answer === 'down') throw new Error('service unavailable');
      if (answer === 'hang') {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('timeout')));
        });
      }
      return Response.json(answer.body ?? {}, { status: answer.status });
    },
  } as unknown as Fetcher;
}

const YES: Answer = { status: 200, body: { valid: true } };
const NO: Answer = { status: 200, body: { valid: false } };

function visit(
  path: string,
  apis: { prod?: Answer; test?: Answer; limited?: boolean; seen?: Seen[]; method?: string } = {},
  ip = '203.0.113.9',
): Promise<Response> {
  const seen = apis.seen ?? [];
  const bindings = {
    ASSETS: env.ASSETS,
    SITE_URL: env.SITE_URL,
    HELLO_EMAIL: env.HELLO_EMAIL,
    CONTACT_EMAIL: env.CONTACT_EMAIL,
    API_PRODUCTION: fakeApi(apis.prod ?? NO, seen),
    API_TEST: fakeApi(apis.test ?? NO, seen),
    INVITE_LIMITER: { limit: async () => ({ success: !apis.limited }) },
  } as unknown as Env;
  return Promise.resolve(
    worker.fetch(
      new Request(`http://site.test${path}`, {
        method: apis.method ?? 'GET',
        headers: { 'CF-Connecting-IP': ip },
      }),
      bindings,
    ),
  );
}

const INVALID = 'Este código venció o no existe.';
const NEW_CODE = 'Pedile a tu profe uno nuevo.';

describe('/i/<code>', () => {
  it('shows a valid code big, with the copy button and the steps', async () => {
    const res = await visit('/i/KLK4829', { prod: YES });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('<p class="code" aria-label="Código de invitación">KLK-4829</p>');
    expect(body).toContain('id="copy"');
    expect(body).toContain('data-code="KLK-4829"');
    expect(body).toContain('Copiar</button>');
    expect(body).toContain('Abrí Kalk → Mis profes → Escribir código');
    expect(body).not.toContain(INVALID);
    expect(body).toContain('<html lang="es-AR">');
  });

  it.each(['/i/KLK4829', '/i/klk-4829', '/i/4829', '/i/kLk4829/', '/i/klk%2D4829'])(
    '%s is the same code in any spelling',
    async (path) => {
      const body = await (await visit(path, { test: YES })).text();
      expect(body).toContain('>KLK-4829</p>');
    },
  );

  it('is valid if either API says so, and asks both with the visitor IP', async () => {
    const seen: Seen[] = [];
    const body = await (await visit('/i/KLK4829', { prod: NO, test: YES, seen })).text();
    expect(body).toContain('Tu código de profe');
    expect(seen).toHaveLength(2);
    for (const call of seen) {
      expect(new URL(call.url).pathname).toBe('/invites/KLK4829/status');
      expect(call.ip).toBe('203.0.113.9');
    }
  });

  it('says it expired or does not exist when both APIs say no, with no code and no coach', async () => {
    const res = await visit('/i/KLK4829', { prod: NO, test: NO });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain(INVALID);
    expect(body).toContain(NEW_CODE);
    expect(body).not.toContain('KLK-4829');
    expect(body).not.toContain('id="copy"');
    expect(body).not.toContain('<script');
  });

  it.each(['/i/nope', '/i/KLK-123', '/i/KLK48290', '/i/KLK0000', '/i/%E0%A4%A', '/i/'])(
    '%s is a malformed code: invalid, and the APIs are never asked',
    async (path) => {
      const seen: Seen[] = [];
      const res = await visit(path, { prod: YES, test: YES, seen });
      const body = await res.text();
      if (path === '/i/') {
        expect(res.status).toBe(404);
        return;
      }
      expect(body).toContain(INVALID);
      expect(seen).toEqual([]);
    },
  );

  it.each<[string, Answer, Answer]>([
    ['429', { status: 429, body: { error: 'rate_limited' } }, NO],
    ['down', 'down', NO],
    ['500', { status: 500 }, { status: 500 }],
    ['garbage', { status: 200, body: { nope: 1 } }, NO],
  ])(
    'cannot tell when an API answers %s: generic page that still shows the code',
    async (_name, prod, test) => {
      const res = await visit('/i/KLK4829', { prod, test });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain('No pudimos comprobar el código');
      expect(body).toContain('>KLK-4829</p>');
      expect(body).toContain('Escribir código');
      expect(body).not.toContain(INVALID);
    },
  );

  it('gives up on a hanging API after a few seconds', async () => {
    const body = await (await visit('/i/KLK4829', { prod: 'hang', test: NO })).text();
    expect(body).toContain('No pudimos comprobar el código');
  }, 10_000);

  it('a valid answer wins over the other API being down', async () => {
    const body = await (await visit('/i/KLK4829', { prod: 'down', test: YES })).text();
    expect(body).toContain('Tu código de profe');
  });

  it("past the site's own limit answers 429 with the generic page and asks no API", async () => {
    const seen: Seen[] = [];
    const res = await visit('/i/KLK4829', { prod: YES, limited: true, seen });
    expect(res.status).toBe(429);
    expect(await res.text()).toContain('No pudimos comprobar el código');
    expect(seen).toEqual([]);
  });

  it('is never cached or indexed, and keeps the CSP strict with a hash for the one script', async () => {
    for (const apis of [{ prod: YES }, { prod: NO }, { prod: 'down' as const }]) {
      const res = await visit('/i/KLK4829', apis);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      const body = await res.text();
      expect(body).toContain('<meta name="robots" content="noindex, nofollow">');
      const csp = res.headers.get('content-security-policy')!;
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain(`script-src 'sha256-${await copyScriptHash()}'`);
      expect(csp.match(/script-src[^;]*/)![0]).not.toContain('unsafe');
    }
  });

  it('inlines exactly the hashed script and nothing else', async () => {
    const body = await (await visit('/i/KLK4829', { prod: YES })).text();
    expect(body.match(/<script/g)).toHaveLength(1);
    expect(body).toContain(`<script>${COPY_SCRIPT}</script>`);
    expect(body).not.toContain('<img');
  });

  it('answers HEAD without a body and other methods with 405', async () => {
    const head = await visit('/i/KLK4829', { prod: YES, method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect((await visit('/i/KLK4829', { method: 'POST' })).status).toBe(405);
  });
});
