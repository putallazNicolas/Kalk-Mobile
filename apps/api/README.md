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
