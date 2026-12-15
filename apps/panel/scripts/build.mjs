// Builds the panel: the web export of apps/mobile into apps/panel/dist.
// Usage: PANEL_ENV=production|test node scripts/build.mjs
// The panel origin and the API come from here (one place), never from the code.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');
const mobile = join(here, '..', '..', 'mobile');

const ENVIRONMENTS = {
  production: { api: 'https://api.kalk.com.ar', panel: 'https://app.kalk.com.ar' },
  test: { api: 'https://api-test.kalk.com.ar', panel: 'https://app-test.kalk.com.ar' },
};
const name = process.env.PANEL_ENV ?? 'production';
const target = ENVIRONMENTS[name];
if (!target) throw new Error(`PANEL_ENV must be one of ${Object.keys(ENVIRONMENTS).join(', ')}`);

rmSync(dist, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', dist], {
  cwd: mobile,
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_API_URL: target.api, EXPO_PUBLIC_PANEL_URL: target.panel },
});
