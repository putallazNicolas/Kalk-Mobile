import { describe, expect, it } from '@jest/globals';

import { DEFAULT_API_URL, resolveApiUrl } from './config';

describe('resolveApiUrl', () => {
  it('defaults to the local wrangler dev', () => {
    expect(resolveApiUrl(undefined)).toBe(DEFAULT_API_URL);
    expect(resolveApiUrl('  ')).toBe('http://localhost:8787');
  });
  it('uses the variable without a trailing slash', () => {
    expect(resolveApiUrl('https://api.getkalk.app/')).toBe('https://api.getkalk.app');
  });
});
