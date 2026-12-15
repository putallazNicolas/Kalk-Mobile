// Kalk coach panel Worker: serves the static web export with strict headers. No third-party script
// can run: the only origins allowed are this one and the API (connect-src).

/** Strict CSP: scripts only from this origin (Expo's export has no inline script). */
export function panelCsp(apiUrl: string): string {
  const api = new URL(apiUrl).origin;
  return [
    "default-src 'none'",
    "script-src 'self'",
    // react-native-web writes its styles at runtime.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${api}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

/** Hashed bundles under /_expo/static never change; everything else (index, routes) is never cached. */
function cacheControl(pathname: string, contentType: string): string {
  if (pathname.startsWith('/_expo/static/')) return 'public, max-age=31536000, immutable';
  if (contentType.startsWith('text/html')) return 'no-store';
  return 'public, max-age=3600';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const { pathname } = new URL(request.url);
    const asset = await env.ASSETS.fetch(request);
    const headers = new Headers(asset.headers);
    const type = headers.get('Content-Type') ?? '';
    for (const [name, value] of Object.entries(SECURITY)) headers.set(name, value);
    headers.set('Cache-Control', cacheControl(pathname, type));
    if (type.startsWith('text/html')) {
      headers.set('Content-Security-Policy', panelCsp(env.API_URL));
      headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return new Response(asset.body, {
      status: asset.status,
      statusText: asset.statusText,
      headers,
    });
  },
} satisfies ExportedHandler<Env>;
