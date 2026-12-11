/**
 * Test-only: runs the real Kalk API Worker (apps/api) locally with `wrangler dev` (workerd + a
 * local D1 with the real migrations, EMAIL_MODE "reveal" so the login code comes in the response)
 * so the sync engine can be tested end to end. Not exported from the package.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AuthSession } from '../contracts';
import type { FetchLike } from '../sync/engine';

const ROOT = path.resolve(__dirname, '../../../..');
const API_DIR = path.join(ROOT, 'apps/api');
const WRANGLER = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');

export interface RunningWorker {
  baseUrl: string;
  /** The real network: plain `fetch` against the Worker. */
  fetch: FetchLike;
  /** The two requests of a code login (/auth/code in reveal mode, then /auth/verify). */
  login(email: string, deviceId: string): Promise<AuthSession>;
  /** Runs SQL on the Worker's local D1 (seeding rows no endpoint creates yet). */
  exec(sql: string): Promise<void>;
  stop(): Promise<void>;
}

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });

const run = (args: string[]): Promise<void> =>
  new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [WRANGLER, ...args],
      { cwd: API_DIR, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } },
      (error, _stdout, stderr) =>
        error ? reject(new Error(`wrangler failed: ${stderr}`)) : resolve(),
    );
  });

export async function startWorker(testEmails: string[]): Promise<RunningWorker> {
  const persist = await mkdtemp(path.join(tmpdir(), 'kalk-e2e-'));
  await run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist]);
  const port = await freePort();
  // Its own inspector port too: two Workers started together (parallel Jest files) must not collide on 9229.
  const inspectorPort = await freePort();
  const child: ChildProcess = spawn(
    process.execPath,
    [
      WRANGLER,
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--inspector-port',
      String(inspectorPort),
      '--persist-to',
      persist,
      '--var',
      'EMAIL_MODE:reveal',
      '--var',
      `TEST_EMAILS:${testEmails.join(',')}`,
      '--var',
      'AUTH_SECRET:e2e-only-secret',
    ],
    {
      cwd: API_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let log = '';
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  await new Promise<void>((resolve, reject) => {
    const timeout = globalThis.setTimeout(
      () => reject(new Error(`the Worker did not start in time:\n${log}`)),
      90_000,
    );
    const onData = (chunk: unknown) => {
      log += String(chunk);
      if (log.includes('Ready on')) {
        globalThis.clearTimeout(timeout);
        resolve();
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', () => {
      globalThis.clearTimeout(timeout);
      reject(new Error(`the Worker exited early:\n${log}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const realFetch = (globalThis as unknown as { fetch: FetchLike }).fetch;
  const post = async (path: string, body: unknown) => {
    const res = await realFetch(baseUrl + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  return {
    baseUrl,
    fetch: realFetch,
    async login(email, deviceId) {
      const code = await post('/auth/code', { email, locale: 'es' });
      const revealed = (code.json as { code?: string }).code;
      if (!revealed) throw new Error('the Worker did not reveal the login code');
      const verified = await post('/auth/verify', { email, code: revealed, deviceId });
      if (verified.status !== 200) throw new Error(`verify failed: ${verified.status}`);
      return verified.json as AuthSession;
    },
    async exec(sql) {
      await run(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--command', sql]);
    },
    async stop() {
      child.kill('SIGTERM');
      let force: ReturnType<typeof globalThis.setTimeout> | undefined;
      const forced = new Promise<void>((resolve) => {
        force = globalThis.setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 10_000);
      });
      await Promise.race([exited, forced]);
      globalThis.clearTimeout(force);
      await exited;
      child.stdout?.destroy();
      child.stderr?.destroy();
      await rm(persist, { recursive: true, force: true });
    },
  };
}
