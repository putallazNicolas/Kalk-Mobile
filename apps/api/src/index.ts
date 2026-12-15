import { Hono, type MiddlewareHandler } from 'hono';
import { authRoutes, type AppEnv, type Deps } from './auth';
import { coachRoutes } from './coach/routes';
import { syncRoutes } from './sync';

export type { AppEnv, Deps } from './auth';

const EMAIL_MODES: readonly string[] = ['log', 'reveal', 'send'];
/** Where the login code may be handed back in the response (the deployed test env and local dev). */
const REVEAL_ENVIRONMENTS: readonly string[] = ['test', 'development'];

/**
 * Config problems that must stop every request, not just login: "reveal" hands the login code to
 * the caller, so it can never run in production.
 */
export function configError(env: Env): string | null {
  if (!EMAIL_MODES.includes(env.EMAIL_MODE)) return 'invalid EMAIL_MODE';
  // Allowlist, not denylist: "reveal" only where it is meant to be (a typo like "prod" must not open it).
  if (env.EMAIL_MODE === 'reveal' && !REVEAL_ENVIRONMENTS.includes(env.ENVIRONMENT)) {
    return `EMAIL_MODE "reveal" is only allowed in ${REVEAL_ENVIRONMENTS.join(' and ')}`;
  }
  if (!env.AUTH_SECRET) return 'AUTH_SECRET is not set';
  return null;
}

const CORS_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_HEADERS = 'authorization, content-type';

/**
 * CORS for the coach web panel, and only for it: `APP_ORIGIN` is the one origin that may call the API
 * from a browser. The API authenticates with a bearer token (no cookies), so credentials are not
 * needed. Any other origin gets no CORS headers at all (the browser then blocks the response); native
 * apps send no Origin and are not affected.
 */
function cors(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const origin = c.req.header('Origin');
    const allowed = Boolean(origin) && Boolean(c.env.APP_ORIGIN) && origin === c.env.APP_ORIGIN;
    if (c.req.method === 'OPTIONS' && c.req.header('Access-Control-Request-Method')) {
      if (!allowed) return c.body(null, 204);
      return c.body(null, 204, {
        'Access-Control-Allow-Origin': origin as string,
        'Access-Control-Allow-Methods': CORS_METHODS,
        'Access-Control-Allow-Headers': CORS_HEADERS,
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      });
    }
    await next();
    if (allowed) c.res.headers.set('Access-Control-Allow-Origin', origin as string);
    c.res.headers.append('Vary', 'Origin');
  };
}

export function createApp(deps: Deps = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', cors());

  app.use('*', async (c, next) => {
    const problem = configError(c.env);
    if (problem) {
      console.error(`config error: ${problem}`);
      return c.json({ error: 'config_error' }, 500);
    }
    await next();
  });

  app.get('/health', (c) => c.json({ ok: true, environment: c.env.ENVIRONMENT }));
  app.route('/', authRoutes(deps));
  app.route('/', syncRoutes(deps));
  app.route('/', coachRoutes(deps));

  return app;
}

export const app = createApp();

export default app;
