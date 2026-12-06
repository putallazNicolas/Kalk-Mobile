import { Hono } from 'hono';
import { authRoutes, type AppEnv, type Deps } from './auth';

export type { AppEnv, Deps } from './auth';

const EMAIL_MODES: readonly string[] = ['log', 'reveal', 'send'];

/**
 * Config problems that must stop every request, not just login: "reveal" hands the login code to
 * the caller, so it can never run in production.
 */
export function configError(env: Env): string | null {
  if (!EMAIL_MODES.includes(env.EMAIL_MODE)) return 'invalid EMAIL_MODE';
  if (env.ENVIRONMENT === 'production' && env.EMAIL_MODE === 'reveal') {
    return 'EMAIL_MODE "reveal" is not allowed in production';
  }
  if (!env.AUTH_SECRET) return 'AUTH_SECRET is not set';
  return null;
}

export function createApp(deps: Deps = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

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

  return app;
}

export const app = createApp();

export default app;
