import type { CoachClient, CoachInvite, CoachLink, CoachResult } from '@gym/core';

/**
 * Web preview only (`?coach=`): a coach API that answers from memory, to draw design/P1 to P3
 * without a server. Never used in a real build (`PREVIEW_COACH` is null there).
 */
const HOUR = 3_600_000;
const ok = <T>(value: T): Promise<CoachResult<T>> => Promise.resolve({ ok: true, value });
const person = (name: string, id: string) => ({
  userId: id,
  displayName: name,
  email: `${id}@mail.com`,
});

function link(id: string, name: string, since: string): CoachLink {
  return { id, status: 'active', createdAt: since, consentAt: since, other: person(name, id) };
}

function invites(kind: string): CoachInvite[] {
  const now = Date.now();
  const mk = (
    i: number,
    status: CoachInvite['status'],
    label: string | undefined,
    code: string,
    leftH: number,
  ): CoachInvite => ({
    id: `inv${i}`,
    ...(label ? { label } : {}),
    code: `KLK-${code}`,
    url: `https://kalk.com.ar/i/KLK${code}`,
    status,
    expiresAt: new Date(now + leftH * HOUR).toISOString(),
    createdAt: new Date(now - 6 * HOUR).toISOString(),
  });
  if (kind === 'vacio') return [];
  if (kind === 'muchas')
    return Array.from({ length: 30 }, (_, i) =>
      mk(
        i,
        (['pending', 'accepted', 'expired'] as const)[i % 3] ?? 'pending',
        i % 4 === 0 ? undefined : `Alumno con un nombre bastante largo número ${i + 1}`,
        `${'ABCDEFGHJK'[i % 10]}${(i % 8) + 2}${(i % 7) + 2}${'MNPQRSTUVW'[i % 10]}`,
        i % 3 === 0 ? 18 : -2,
      ),
    );
  return [
    mk(1, 'pending', 'Juan Pérez', '4829', 18),
    mk(2, 'accepted', 'Camila Rojas', '7HPX', -3),
    mk(3, 'pending', undefined, '2KQM', 0.4),
    mk(4, 'pending', 'Martín', '9TWZ', -1),
  ];
}

export function createPreviewCoachClient(kind: string): CoachClient {
  const list = invites(kind);
  const down = kind === 'offline';
  const fail = <T>(): Promise<CoachResult<T>> => Promise.resolve({ ok: false, reason: 'offline' });
  const since = '2026-10-08T12:00:00.000Z';
  return withFallback({
    setProfile: (displayName: string) => ok({ displayName }),
    createInvite: (label?: string) =>
      down
        ? fail<CoachInvite>()
        : ok<CoachInvite>({
            id: 'new',
            ...(label ? { label } : {}),
            code: 'KLK-4829',
            url: 'https://kalk.com.ar/i/KLK4829',
            status: 'pending',
            expiresAt: new Date(Date.now() + 24 * HOUR - 1000).toISOString(),
            createdAt: new Date().toISOString(),
          }),
    listInvites: () => (down ? fail() : ok({ invites: list })),
    renewInvite: () => fail(),
    cancelInvite: () => ok(undefined),
    previewInvite: () =>
      ok({ coach: { displayName: 'Lucía Fernández' }, expiresAt: new Date().toISOString() }),
    acceptInvite: () => ok({ link: link('l1', 'Lucía Fernández', since) }),
    rejectInvite: () => ok(undefined),
    listLinks: () =>
      down
        ? fail()
        : ok({
            asCoach: kind === 'lista' ? [link('s1', 'Camila Rojas', since)] : [],
            asStudent:
              kind === 'dos'
                ? [
                    link('c1', 'Lucía Fernández', since),
                    link('c2', 'Martín Gómez', '2026-11-03T12:00:00.000Z'),
                  ]
                : kind === 'un-profe' || kind === 'alumno'
                  ? [link('c1', 'Lucía Fernández', since)]
                  : [],
          }),
  } satisfies Partial<CoachClient>);
}

/** Anything the preview does not fake answers «sin señal». */
function withFallback(known: Partial<CoachClient>): CoachClient {
  return new Proxy(known as CoachClient, {
    get: (target, key) =>
      key in target
        ? target[key as keyof CoachClient]
        : () => Promise.resolve({ ok: false, reason: 'offline' }),
  });
}
