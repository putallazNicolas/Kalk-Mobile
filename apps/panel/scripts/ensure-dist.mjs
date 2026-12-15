// Tests and typechecks need the assets directory to exist. The real content is the web export
// (scripts/build.mjs); without it this writes a stub that is never deployed (dist/ is gitignored).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  mkdirSync(dist, { recursive: true });
  writeFileSync(
    join(dist, 'index.html'),
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Kalk</title></head><body>stub</body></html>\n',
  );
}
