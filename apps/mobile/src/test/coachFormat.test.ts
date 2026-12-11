import { describe, expect, it } from '@jest/globals';

import {
  codeChars,
  expiresIn,
  inviteMessage,
  inviteView,
  joinNames,
  maskCode,
  shortLink,
  sinceLabel,
} from '../lib/coach/inviteFormat';
import { busyMessage, canTurnOffCoachMode } from '../lib/coach/turnOff';
import { fail, invite, link, ok } from './coachHarness';

describe('invite code field', () => {
  it('fills the mask as it is typed, in capitals, with the dash', () => {
    expect(maskCode(codeChars('4'))).toBe('KLK-4');
    expect(maskCode(codeChars('KLK-48'))).toBe('KLK-48');
    expect(maskCode(codeChars('klk-4829'))).toBe('KLK-4829');
    expect(maskCode(codeChars('klk-7hpx'))).toBe('KLK-7HPX');
  });

  it('takes a pasted code with or without prefix and dash', () => {
    expect(codeChars('KLK4829')).toBe('4829');
    expect(codeChars('4829')).toBe('4829');
    expect(codeChars(' kLk 4829 ')).toBe('4829');
  });

  it('ignores characters no code has and never goes past four', () => {
    expect(codeChars('KLK-0O1I')).toBe('');
    expect(codeChars('KLK-48299')).toBe('4829');
  });

  it('shows nothing (the placeholder) when empty, and lets a backspace return to it', () => {
    expect(maskCode(codeChars('KLK-'))).toBe('');
  });
});

describe('invite texts', () => {
  const inv = invite();
  it('the shared message carries the code and the link of the invite', () => {
    expect(inviteMessage(inv)).toBe(
      'Te invito a entrenar conmigo en Kalk. Tocá el link o poné el código KLK-4829\nhttps://kalk.test/i/KLK4829',
    );
    expect(shortLink(inv.url)).toBe('kalk.test/i/KLK4829');
  });

  it('counts the time left', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(expiresIn('2026-12-12T12:00:00Z', now)).toBe('24 horas');
    expect(expiresIn('2026-12-12T06:00:00Z', now)).toBe('18 h');
    expect(expiresIn('2026-12-11T12:40:00Z', now)).toBe('40 min');
    expect(expiresIn('2026-12-11T11:00:00Z', now)).toBeNull();
  });

  it('a pending invite past its time is expired; revoked reads as cancelled', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(inviteView(invite({ expiresAt: '2026-12-11T11:00:00Z' }), now)).toBe('expired');
    expect(inviteView(invite({ expiresAt: '2026-12-12T11:00:00Z' }), now)).toBe('pending');
    expect(inviteView(invite({ status: 'revoked' }), now)).toBe('cancelled');
  });

  it('lists names and dates in Spanish', () => {
    expect(joinNames(['Ana'])).toBe('Ana');
    expect(joinNames(['Ana', 'Luis'])).toBe('Ana y Luis');
    expect(joinNames(['Ana', 'Luis', 'Eva'])).toBe('Ana, Luis y Eva');
    expect(sinceLabel('2026-10-08T12:00:00Z', new Date('2026-12-11T12:00:00Z'))).toBe(
      'Desde octubre',
    );
    expect(sinceLabel('2025-10-08T12:00:00Z', new Date('2026-12-11T12:00:00Z'))).toBe(
      'Desde octubre de 2025',
    );
  });
});

describe('turning coach mode off', () => {
  const none = () => ok({ asCoach: [], asStudent: [] });
  it('is allowed with no students and no pending invites', async () => {
    const check = await canTurnOffCoachMode({
      listLinks: async () => none(),
      listInvites: async () => ok({ invites: [invite({ status: 'accepted' })] }),
    });
    expect(check).toEqual({ ok: true });
  });

  it('is refused with students or pending invites, and says how many', async () => {
    const check = await canTurnOffCoachMode({
      listLinks: async () => ok({ asCoach: [link('s1', 'Ana')], asStudent: [] }),
      listInvites: async () => ok({ invites: [invite(), invite({ id: 'i2' })] }),
    });
    expect(check).toEqual({ ok: false, reason: 'busy', students: 1, pending: 2 });
    expect(busyMessage(1, 2)).toContain('1 alumno vinculado y 2 invitaciones pendientes');
  });

  it('cannot be checked without signal, but has nothing to check without a session', async () => {
    const offline = await canTurnOffCoachMode({
      listLinks: () => fail('offline'),
      listInvites: () => fail('offline'),
    });
    expect(offline).toEqual({ ok: false, reason: 'offline' });
    const noSession = await canTurnOffCoachMode({
      listLinks: () => fail('unauthorized'),
      listInvites: () => fail('unauthorized'),
    });
    expect(noSession).toEqual({ ok: true });
  });
});
