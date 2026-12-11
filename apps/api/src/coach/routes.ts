import { Hono } from 'hono';
import type { AppEnv, Deps } from '../auth';
import { assignmentRoutes } from './assignments';
import { inviteRoutes } from './invites';
import { linkRoutes } from './links';

/** Profile, invites and links (docs/V3-PLAN.md section 3). Every route needs a login. */
export function coachRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.route('/', inviteRoutes(deps));
  routes.route('/', linkRoutes(deps));
  routes.route('/', assignmentRoutes(deps));
  return routes;
}
