import type { D1Migration } from '@cloudflare/vitest-plugin';

// Test-only binding injected by vitest.config.ts. Secrets are declared in src/secrets.d.ts.
declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
