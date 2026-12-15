import {
  DISPLAY_NAME_MAX_LENGTH,
  type ApiErrorCode,
  type CoachLink,
  type LinksResponse,
  type ProfileUpdate,
} from '@gym/core';
import { Hono } from 'hono';
import { readJson, requireAuth, type AppEnv, type Deps } from '../auth';
import { releasePrograms } from './release';

/** The name a person shows: their display name, else the email's local part. */
export const NAME_SQL = (alias: string) =>
  `COALESCE(NULLIF(${alias}.display_name, ''), substr(${alias}.email, 1, instr(${alias}.email, '@') - 1))`;

interface LinkRow {
  id: string;
  status: 'active' | 'ended';
  created_at: string;
  consent_at: string;
  ended_at: string | null;
  other_id: string;
  other_name: string;
  other_email: string;
}

export function toCoachLink(r: LinkRow): CoachLink {
  return {
    id: r.id,
    status: r.status,
    createdAt: r.created_at,
    consentAt: r.consent_at,
    ...(r.ended_at === null ? {} : { endedAt: r.ended_at }),
    other: { userId: r.other_id, displayName: r.other_name, email: r.other_email },
  };
}

/** One link of `coach_links` as the person on `side` sees it (the other one is `other`). */
export function linkSelect(side: 'coach' | 'student'): string {
  const other = side === 'coach' ? 'student_id' : 'coach_id';
  return `SELECT l.id, l.status, l.created_at, l.consent_at, l.ended_at, u.id AS other_id,
            ${NAME_SQL('u')} AS other_name, u.email AS other_email
          FROM coach_links l JOIN users u ON u.id = l.${other}`;
}

function notFound() {
  return Response.json({ error: 'not_found' satisfies ApiErrorCode }, { status: 404 });
}

export function linkRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  routes.use('/me/*', requireAuth(deps));
  routes.use('/links', requireAuth(deps));
  routes.use('/links/*', requireAuth(deps));

  // GET /me/profile: the name the person set, or null when they never did (the app then asks once).
  routes.get('/me/profile', async (c) => {
    const row = await c.env.DB.prepare('SELECT display_name FROM users WHERE id = ?')
      .bind(c.var.user.id)
      .first<{ display_name: string | null }>();
    return c.json({ displayName: row?.display_name ?? null });
  });

  // PUT /me/profile
  routes.put('/me/profile', async (c) => {
    const body = await readJson(c);
    const name = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    if (name === '' || name.length > DISPLAY_NAME_MAX_LENGTH) {
      return c.json({ error: 'invalid_request' satisfies ApiErrorCode }, 400);
    }
    await c.env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?')
      .bind(name, c.var.user.id)
      .run();
    return c.json({ displayName: name } satisfies ProfileUpdate);
  });

  // GET /links: active links only, each side with the other person.
  routes.get('/links', async (c) => {
    const db = c.env.DB;
    const me = c.var.user.id;
    const [asCoach, asStudent] = await db.batch<LinkRow>([
      db
        .prepare(
          `${linkSelect('coach')} WHERE l.coach_id = ? AND l.status = 'active' ORDER BY l.created_at`,
        )
        .bind(me),
      db
        .prepare(
          `${linkSelect('student')} WHERE l.student_id = ? AND l.status = 'active' ORDER BY l.created_at`,
        )
        .bind(me),
    ]);
    return c.json({
      asCoach: (asCoach?.results ?? []).map(toCoachLink),
      asStudent: (asStudent?.results ?? []).map(toCoachLink),
    } satisfies LinksResponse);
  });

  // DELETE /links/:id: either side may cut it; anybody else gets the same 404 as a missing id.
  routes.delete('/links/:id', async (c) => {
    const db = c.env.DB;
    const me = c.var.user.id;
    const link = await db
      .prepare(
        `SELECT coach_id, student_id FROM coach_links
         WHERE id = ?1 AND status = 'active' AND (coach_id = ?2 OR student_id = ?2)`,
      )
      .bind(c.req.param('id'), me)
      .first<{ coach_id: string; student_id: string }>();
    if (!link) return notFound();
    const nowMs = clock();
    const end = db
      .prepare(
        `UPDATE coach_links SET status = 'ended', ended_at = ?, ended_by = ?, last_seen_workout_at = NULL
         WHERE id = ? AND status = 'active'`,
      )
      .bind(new Date(nowMs).toISOString(), me, c.req.param('id'));
    await releasePrograms(db, link.coach_id, link.student_id, nowMs, [end]);
    return c.body(null, 204);
  });

  return routes;
}
