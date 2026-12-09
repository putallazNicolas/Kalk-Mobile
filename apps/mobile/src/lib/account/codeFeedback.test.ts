import { describe, expect, it } from '@jest/globals';

import { formatCountdown, problemFromVerify, problemText } from './codeFeedback';

describe('A3 error to text', () => {
  it('wrong code says how many attempts are left', () => {
    expect(problemText(problemFromVerify({ ok: false, reason: 'wrong', attemptsLeft: 4 }))).toBe(
      'Ese código no es. Te quedan 4 intentos.',
    );
    expect(problemText(problemFromVerify({ ok: false, reason: 'wrong', attemptsLeft: 1 }))).toBe(
      'Ese código no es. Te queda 1 intento.',
    );
    expect(problemText(problemFromVerify({ ok: false, reason: 'wrong' }))).toBe(
      'Ese código no es.',
    );
  });
  it('expired, too many attempts, offline and unknown errors', () => {
    expect(problemText(problemFromVerify({ ok: false, reason: 'expired' }))).toBe(
      'Este código venció: dura 10 minutos.',
    );
    expect(problemText(problemFromVerify({ ok: false, reason: 'tooManyAttempts' }))).toBe(
      'Demasiados intentos. Probá de nuevo en 15 minutos.',
    );
    expect(problemText(problemFromVerify({ ok: false, reason: 'offline' }))).toBe(
      'Sin señal. El código sigue sirviendo 10 minutos: verificamos cuando vuelva.',
    );
    expect(problemFromVerify({ ok: false, reason: 'error' })).toEqual({ kind: 'error' });
  });
  it('maps each reason to its kind', () => {
    expect(problemFromVerify({ ok: false, reason: 'expired' }).kind).toBe('expired');
    expect(problemFromVerify({ ok: false, reason: 'tooManyAttempts' }).kind).toBe(
      'tooManyAttempts',
    );
    expect(problemFromVerify({ ok: false, reason: 'offline' }).kind).toBe('offline');
  });
});

describe('formatCountdown', () => {
  it('is m:ss', () => {
    expect(formatCountdown(42)).toBe('0:42');
    expect(formatCountdown(14 * 60 + 52)).toBe('14:52');
    expect(formatCountdown(0.2)).toBe('0:01');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});
