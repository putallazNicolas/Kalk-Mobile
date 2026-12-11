/**
 * End to end (real Worker, real SQLite store, real engine): «Soy profe» belongs to the account. One phone
 * signs out of the coach and into a student, then back: the sign-out wipe resets it, each login brings
 * that account's own value, and the phone never uploads the previous account's setting to the next.
 */
import type { SyncPullResponse } from '../contracts';
import { ManualClock, phone } from '../testing/syncHarness';
import { startWorker, type RunningWorker } from '../testing/workerHarness';

jest.setTimeout(180_000);

let worker: RunningWorker;
beforeAll(async () => {
  worker = await startWorker(['coach@mode.test', 'student@mode.test']);
});
afterAll(async () => {
  await worker?.stop();
});

describe('coachMode per account on one phone', () => {
  it('sign-out resets it, each login shows the account value and nothing leaks between accounts', async () => {
    const real = (url: string, init?: Parameters<typeof fetch>[1]) =>
      fetch(url, init).then((res) => ({
        status: res.status,
        json: () => res.json() as Promise<unknown>,
      }));
    const clock = new ManualClock();
    const p = await phone({ baseUrl: worker.baseUrl, fetch: real as never }, clock);
    const coach = await worker.login('coach@mode.test', 'coach-dev');
    const student = await worker.login('student@mode.test', 'student-dev');

    const pulled = async (session: typeof coach) => {
      const res = await fetch(`${worker.baseUrl}/sync/pull?since=0`, {
        headers: { authorization: `Bearer ${session.accessToken}` },
      });
      return (await res.json()) as SyncPullResponse;
    };
    const hasCoachMode = (r: SyncPullResponse) =>
      r.changes.some((c) => c.entity === 'setting' && c.id === 'coachMode');

    // The coach turns it on and it reaches the account.
    await p.engine.login(coach);
    await p.repos.settings.update({ coachMode: true });
    await p.engine.syncNow();
    expect((await p.repos.settings.get()).coachMode).toBe(true);
    expect(hasCoachMode(await pulled(coach))).toBe(true);

    // Signing out wipes it.
    expect(await p.engine.logout()).toEqual({ loggedOut: true, pending: 0 });
    expect((await p.repos.settings.get()).coachMode).toBe(false);

    // The student logs in: no coach mode, and nothing of the coach's was uploaded to them.
    await p.engine.login(student);
    await p.engine.syncNow();
    expect((await p.repos.settings.get()).coachMode).toBe(false);
    expect(hasCoachMode(await pulled(student))).toBe(false);

    // Back to the coach: the account's own value comes down.
    expect(await p.engine.logout()).toEqual({ loggedOut: true, pending: 0 });
    await p.engine.login(coach);
    await p.engine.syncNow();
    expect((await p.repos.settings.get()).coachMode).toBe(true);
    expect(hasCoachMode(await pulled(student))).toBe(false);
  });
});
