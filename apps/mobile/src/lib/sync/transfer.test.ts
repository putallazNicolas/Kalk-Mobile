import { describe, expect, it } from '@jest/globals';

import {
  FAILED_NOTICE,
  OFFLINE_NOTICE,
  REOPENED_LEAD,
  transferInProgress,
  transferTotal,
  transferView,
  type TransferInput,
  type TransferSnapshot,
} from './transfer';

const account: TransferSnapshot = { hasAccount: true, status: 'pendiente' };

function view(snapshot: Partial<TransferSnapshot>, extra: Partial<TransferInput> = {}) {
  return transferView({
    snapshot: { ...account, ...snapshot },
    online: true,
    reopened: false,
    seenTotal: 0,
    ...extra,
  });
}

function progress(v: ReturnType<typeof transferView>) {
  if (v.phase !== 'progress') throw new Error(`expected progress, got ${v.phase}`);
  return v;
}

describe('A4 · pasando tus datos (upload)', () => {
  it('phone 0: 88 of 142, orange, list with the workouts row active', () => {
    const v = progress(view({ firstUpload: { sent: 88, total: 142 } }, { routines: 4 }));
    expect(v.kind).toBe('upload');
    expect(v.title).toBe('Pasando tus datos');
    expect(v.lead).toBe('Lo que hay en este teléfono sube a tu cuenta.');
    expect(v.counter).toEqual({ current: 88, total: 142 });
    expect(v.progress).toBeCloseTo(88 / 142);
    expect(v.paused).toBe(false);
    expect(v.notice).toBeUndefined();
    expect(v.rows).toEqual([
      { label: 'Rutinas', state: 'done', value: '4 de 4' },
      { label: 'Entrenos', state: 'active', value: '88 de 142' },
      { label: 'Notas, accesorios y ajustes', state: 'pending' },
    ]);
  });

  it('phone 1: no signal pauses it (yellow, still) with the notice', () => {
    const offline = progress(view({ firstUpload: { sent: 88, total: 142 } }, { online: false }));
    expect(offline.paused).toBe(true);
    expect(offline.notice).toBe(OFFLINE_NOTICE);
    expect(offline.counter).toEqual({ current: 88, total: 142 });
    // The engine can also say it (pending changes and the server out of reach).
    const unreachable = progress(
      view({ firstUpload: { sent: 88, total: 142 }, status: 'sinSeñal' }),
    );
    expect(unreachable.paused).toBe(true);
    expect(unreachable.notice).toBe(OFFLINE_NOTICE);
  });

  it('a server error with signal pauses it with its own notice', () => {
    const v = progress(view({ firstUpload: { sent: 3, total: 10 }, status: 'error' }));
    expect(v.paused).toBe(true);
    expect(v.notice).toBe(FAILED_NOTICE);
  });

  it('phone 2: reopened keeps the count and says it continues', () => {
    const v = progress(view({ firstUpload: { sent: 89, total: 142 } }, { reopened: true }));
    expect(v.lead).toBe(REOPENED_LEAD);
    expect(v.counter).toEqual({ current: 89, total: 142 });
  });

  it('marks the workouts row done when everything was sent', () => {
    const v = progress(view({ firstUpload: { sent: 142, total: 142 } }));
    expect(v.rows[1]).toEqual({ label: 'Entrenos', state: 'done', value: '142 de 142' });
  });

  it('with no workouts to send there is no counter and no count in the row', () => {
    const v = progress(view({ firstUpload: { sent: 0, total: 0 } }));
    expect(v.counter).toBeUndefined();
    expect(v.progress).toBe(0);
    expect(v.rows[1]).toEqual({ label: 'Entrenos', state: 'active' });
  });

  it('200 workouts: the counter and bar stay in range', () => {
    const v = progress(view({ firstUpload: { sent: 200, total: 200 } }));
    expect(v.progress).toBe(1);
    expect(v.counter).toEqual({ current: 200, total: 200 });
  });
});

describe('A4 · bajando tu cuenta (bootstrap)', () => {
  it('phone 3: 3 of 4 workouts, records done, last workouts active', () => {
    const v = progress(view({ bootstrap: { received: 3, total: 4 } }));
    expect(v.kind).toBe('download');
    expect(v.title).toBe('Bajando tu cuenta');
    expect(v.lead).toContain('tus últimos 4 entrenos');
    expect(v.counter).toEqual({ current: 3, total: 4 });
    expect(v.rows).toEqual([
      { label: 'Rutinas', state: 'done' },
      { label: 'Récords y mejores series', state: 'active', value: '4 entrenos' },
      { label: 'Últimos entrenos completos', state: 'active', value: '3 de 4' },
      { label: 'Notas, accesorios y ajustes', state: 'pending' },
    ]);
  });

  it('with 142 workouts only the newest 4 count as complete', () => {
    const v = progress(view({ bootstrap: { received: 10, total: 142 } }));
    expect(v.rows[2]).toEqual({
      label: 'Últimos entrenos completos',
      state: 'done',
      value: '4 de 4',
    });
    expect(v.rows[1]?.state).toBe('active');
    expect(v.rows[1]?.value).toBe('142 entrenos');
  });

  it('goes first when both are in progress (the engine downloads before it uploads)', () => {
    const v = progress(
      view({ bootstrap: { received: 1, total: 5 }, firstUpload: { sent: 0, total: 3 } }),
    );
    expect(v.kind).toBe('download');
  });

  it('offline pauses it', () => {
    const v = progress(view({ bootstrap: { received: 1, total: 5 } }, { online: false }));
    expect(v.paused).toBe(true);
    expect(v.notice).toBe(OFFLINE_NOTICE);
  });

  it('an empty account has no counter', () => {
    const v = progress(view({ bootstrap: { received: 0, total: 0 } }));
    expect(v.counter).toBeUndefined();
  });
});

describe('A4 · listo', () => {
  it('phone 5: the two were joined', () => {
    const v = view({ merged: { phoneWorkouts: 12, accountWorkouts: 142 } });
    expect(v).toMatchObject({
      phase: 'done',
      title: 'Listo',
      merged: true,
      lead: 'Juntamos los dos: 12 entrenos de este teléfono y 142 de tu cuenta. Ahora tenés 154.',
    });
    if (v.phase !== 'done') return;
    expect(v.rows[1]).toEqual({ label: 'Entrenos', state: 'done', value: '154' });
    expect(v.note).toContain('queda una sola');
  });

  it('one workout on the phone is singular', () => {
    const v = view({ merged: { phoneWorkouts: 1, accountWorkouts: 5 } });
    expect(v.phase === 'done' && v.lead).toContain('1 entreno de este teléfono');
  });

  it('without a join it says how many are in the account', () => {
    const v = view({}, { seenTotal: 142 });
    expect(v).toMatchObject({
      phase: 'done',
      merged: false,
      lead: '142 entrenos en tu cuenta. Desde ahora se respaldan solos.',
    });
    expect(view({}, { seenTotal: 1 })).toMatchObject({
      lead: '1 entreno en tu cuenta. Desde ahora se respaldan solos.',
    });
  });

  it('nothing moved and nothing joined: straight to Hoy', () => {
    expect(view({}, { seenTotal: 0 })).toEqual({ phase: 'nothing' });
  });
});

describe('A4 · before and around', () => {
  it('without an account yet there is nothing to draw', () => {
    expect(view({ hasAccount: false })).toEqual({ phase: 'waiting' });
  });

  it('transferInProgress: the first upload or download, only with an account', () => {
    expect(transferInProgress({ ...account, firstUpload: { sent: 0, total: 1 } })).toBe(true);
    expect(transferInProgress({ ...account, bootstrap: { received: 0, total: 1 } })).toBe(true);
    expect(transferInProgress(account)).toBe(false);
    expect(
      transferInProgress({
        hasAccount: false,
        status: 'todoSubido',
        firstUpload: { sent: 0, total: 1 },
      }),
    ).toBe(false);
  });

  it('transferTotal: the biggest of the upload and the download', () => {
    expect(
      transferTotal({
        ...account,
        firstUpload: { sent: 1, total: 12 },
        bootstrap: { received: 1, total: 142 },
      }),
    ).toBe(142);
    expect(transferTotal(account)).toBe(0);
  });
});
