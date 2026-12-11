# @gym/site

Public Kalk site: a Cloudflare Worker (`kalk-site`) that serves `/` ("próximamente", per `docs/web-proximamente.md`), `/privacidad` (es) and `/privacy` (en).
Server-rendered strings, inline CSS, no JS, no cookies, no analytics; only the home loads Google Fonts.
Files in `public/` (og image, favicons) are served by Workers static assets before the Worker runs.
`vars.SITE_URL` and `vars.HELLO_EMAIL` feed the home's share tags and contact link.
The contact email comes from `vars.CONTACT_EMAIL` in `wrangler.jsonc`; links are relative, so no domain is hard-coded.
Develop with `npm run dev`, test with `npm test` (both inside `apps/site`).
Deploy: Actions → Deploy site → Run workflow (needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets).
Attach the custom domain in the Cloudflare dashboard (Workers → kalk-site → Settings → Domains).
`/i/<code>` shows an invite code (valid per `GET /invites/:code/status` of the two APIs, service bindings `API_PRODUCTION` and `API_TEST`); no-store, noindex, one hashed inline script. Deploy both APIs before the site.
