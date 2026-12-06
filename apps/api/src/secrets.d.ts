// Secrets are not in wrangler.jsonc, so `wrangler types` does not know them. They come from .dev.vars
// locally and `wrangler secret put` when deployed. Declared on both the global and namespaced Env.
interface Env {
  AUTH_SECRET: string;
}
declare namespace Cloudflare {
  interface Env {
    AUTH_SECRET: string;
  }
}
