import { describe, expect, it } from '@jest/globals';

import { codeDigits, parsePastedCode, sanitizeCode, shouldAutoSubmit } from './code';

describe('sanitizeCode', () => {
  it('keeps digits only, at most 6', () => {
    expect(sanitizeCode('48a2 9-1')).toBe('48291');
    expect(sanitizeCode('12345678')).toBe('123456');
    expect(sanitizeCode('')).toBe('');
  });
});

describe('parsePastedCode', () => {
  it('reads a plain, spaced or hyphenated code', () => {
    expect(parsePastedCode('482913')).toBe('482913');
    expect(parsePastedCode(' 482 913\n')).toBe('482913');
    expect(parsePastedCode('482-913')).toBe('482913');
  });
  it('finds the code inside a sentence', () => {
    expect(parsePastedCode('Tu código de Kalk es 482913. Dura 10 minutos.')).toBe('482913');
  });
  it('ignores numbers that are not a 6 digit code', () => {
    expect(parsePastedCode('12345')).toBeNull();
    expect(parsePastedCode('1234567')).toBeNull();
    expect(parsePastedCode('hola')).toBeNull();
    expect(parsePastedCode(null)).toBeNull();
    expect(parsePastedCode(undefined)).toBeNull();
  });
});

describe('shouldAutoSubmit', () => {
  it('fires when the sixth digit arrives, typed or pasted', () => {
    expect(shouldAutoSubmit('48291', '482913')).toBe(true);
    expect(shouldAutoSubmit('', '482913')).toBe(true);
  });
  it('does not fire before 6 digits nor while editing a full code', () => {
    expect(shouldAutoSubmit('4829', '48291')).toBe(false);
    expect(shouldAutoSubmit('482913', '482914')).toBe(false);
    expect(shouldAutoSubmit('482913', '48291')).toBe(false);
  });
});

describe('codeDigits', () => {
  it('fills six boxes', () => {
    expect(codeDigits('48')).toEqual(['4', '8', '', '', '', '']);
  });
});
