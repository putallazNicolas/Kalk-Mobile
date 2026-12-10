import { homePage, notFoundPage, privacyEn, privacyEs } from './pages';

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'public, max-age=3600',
};

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: HEADERS });
}

export default {
  fetch(request: Request, env: Env): Response {
    const { pathname } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    switch (path) {
      case '/':
        return html(homePage());
      case '/privacidad':
        return html(privacyEs(env.CONTACT_EMAIL));
      case '/privacy':
        return html(privacyEn(env.CONTACT_EMAIL));
      default:
        return html(notFoundPage(), 404);
    }
  },
} satisfies ExportedHandler<Env>;
