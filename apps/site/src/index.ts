import { HOME_CSP, homePage } from './home';
import { checkInvite, copyScriptHash, inviteCsp, invitePage, parseInviteCode } from './invite';
import { notFoundPage, privacyEn, privacyEs } from './pages';

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'public, max-age=3600',
};

function html(body: string, status = 200, csp?: string): Response {
  const headers = csp ? { ...HEADERS, 'Content-Security-Policy': csp } : HEADERS;
  return new Response(body, { status, headers });
}

/** /i/<code>: never cached, never indexed, and never says who invites. */
async function invite(request: Request, env: Env, raw: string): Promise<Response> {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Malformed escapes are just a bad code.
  }
  const code = parseInviteCode(decoded);
  const csp = inviteCsp(await copyScriptHash());
  const page = (state: 'valid' | 'invalid' | 'unknown', status = 200) =>
    new Response(request.method === 'HEAD' ? null : invitePage(state, code ?? ''), {
      status,
      headers: {
        ...HEADERS,
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  if (!code) return page('invalid');
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  // The site's own limit first; past it we still show the code to type, without asking the APIs.
  const { success } = await env.INVITE_LIMITER.limit({ key: ip });
  if (!success) return page('unknown', 429);
  return page(await checkInvite([env.API_PRODUCTION, env.API_TEST], code, ip));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    if (path.startsWith('/i/')) return invite(request, env, path.slice(3));
    switch (path) {
      case '/':
        return html(
          homePage({
            siteUrl: env.SITE_URL,
            helloEmail: env.HELLO_EMAIL,
            year: new Date().getUTCFullYear(),
          }),
          200,
          HOME_CSP,
        );
      case '/privacidad':
        return html(privacyEs(env.CONTACT_EMAIL));
      case '/privacy':
        return html(privacyEn(env.CONTACT_EMAIL));
      default:
        return html(notFoundPage(), 404);
    }
  },
} satisfies ExportedHandler<Env>;
