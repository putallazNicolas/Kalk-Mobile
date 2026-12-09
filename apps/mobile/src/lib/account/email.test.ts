import { describe, expect, it } from '@jest/globals';

import { isPlausibleEmail, normalizeEmail } from './email';

describe('email', () => {
  it('accepts normal and long addresses', () => {
    expect(isPlausibleEmail('nicolas.putallaz@gmail.com')).toBe(true);
    expect(isPlausibleEmail(' Maria.Fernanda@estudiantes.lasalleflorida.edu.ar ')).toBe(true);
  });
  it('rejects incomplete ones', () => {
    for (const bad of [
      '',
      'nico',
      'nico@',
      'nico@gmail',
      'nico@gmail.',
      '@gmail.com',
      'a b@c.com',
    ]) {
      expect(isPlausibleEmail(bad)).toBe(false);
    }
  });
  it('normalizes', () => {
    expect(normalizeEmail('  Nico@Gmail.COM ')).toBe('nico@gmail.com');
  });
});
