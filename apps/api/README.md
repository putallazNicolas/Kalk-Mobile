# @gym/api

Kalk API: a Cloudflare Worker (Hono + D1) for code login and sync. Plan: `docs/V2-PLAN.md`.

## Setup

```sh
npm ci                                             # from the repo root
cp apps/api/.dev.vars.example apps/api/.dev.vars   # local secrets (never committed)
```

`wrangler.jsonc` has `<PLACEHOLDER>` ids for the Cloudflare account and D1 databases; the owner fills them
(docs/SETUP-CLOUDFLARE.md). Local runs and tests do not need an account.

## Commands (from `apps/api/` or with `-w @gym/api`)

- `npm run dev`: `wrangler dev` with a local D1. Apply migrations first:
  `npx wrangler d1 migrations apply DB --local`. Then `curl localhost:8787/health`.
- `npm test`: Vitest in `workerd` (`@cloudflare/vitest-plugin`); migrations are applied to a fresh local D1.
- `npm run typecheck`: `tsc`.
- `npm run types`: regenerate `worker-configuration.d.ts` (not committed; `typecheck` and `test` run it first).

## Migrations

Versioned SQL in `migrations/NNNN_name.sql` (Wrangler format). Never edit one that was applied anywhere:
add the next number.

## Coaching (V3, migration `0003_coaching.sql`)

Tables: `users.display_name`, `coach_invites` (single use, 24 h, code stored as is, status + partial unique index on
pending codes), `coach_links` (partial unique index: one active link per coach/student pair; `consent_at`),
`program_assignments` (filled by the next PR). All new tables have a nullable `org_id`. Code in `src/coach/`:

- `PUT /me/profile`
- `POST/GET /coach/invites`, `POST /coach/invites/:id/renew`, `DELETE /coach/invites/:id` (cancel a pending one)
- `GET /invites/:code`, `POST /invites/:code/accept` (`{consent:true}`), `POST /invites/:code/reject`: rate limited per account and IP
- `GET /invites/:code/status`: public, `{valid}` only, rate limited per IP
- `GET /links`, `DELETE /links/:id` (ending a link releases the coach's programs to the student and tombstones the coach's comments: `release.ts`)
- `canCoach(db, coachId, studentId)` (`permissions.ts`) is the only gate for every `/coach/*` endpoint.
- `DELETE /account` ends the user's coach links (releasing programs) and removes their links, invites and assignments.

Invite links use the `SITE_URL` var.

Assigned programs (`0004_assignment_fields.sql`, `src/coach/assignments.ts`, `program.ts`):

- `POST /coach/assignments`, `GET /coach/students/:studentId/assignments`, `GET|PUT|DELETE /coach/assignments/:id`, all gated by `canCoach`; a coach only sees and edits their own assignments (anything else is 404).
- `PUT` is a diff against the stored rows in one atomic batch (compare-and-set on `version`; 409 `version_conflict` with `current`). `DELETE` writes tombstones.
- `/sync/push`: a row whose `author_id` is not its owner accepts only `OWNER_WRITABLE_FIELDS` changes; anything else is `rejected` / `read_only` with the stored row in `current`.
