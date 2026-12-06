import { Hono } from 'hono';

export type AppEnv = { Bindings: Env };

export const app = new Hono<AppEnv>();

app.get('/health', (c) => c.json({ ok: true, environment: c.env.ENVIRONMENT }));

export default app;
