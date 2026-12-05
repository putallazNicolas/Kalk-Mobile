import { describe, expect, it } from '@jest/globals';

import { inputToKg, weightToInput } from './format';

describe('weight inputs', () => {
  it('shows a stored weight with the decimal comma', () => {
    expect(weightToInput(82.5, 'kg')).toBe('82,5');
    expect(weightToInput(80, 'kg')).toBe('80');
    expect(weightToInput(undefined, 'kg')).toBe('');
    expect(weightToInput(45.359237, 'lb')).toBe('100');
  });

  it('saves the same weight typed with a comma or a dot', () => {
    expect(inputToKg('82,5', 'kg')).toBe(82.5);
    expect(inputToKg('82.5', 'kg')).toBe(82.5);
  });

  it('round-trips what the field shows', () => {
    expect(inputToKg(weightToInput(82.5, 'kg'), 'kg')).toBe(82.5);
  });
});
