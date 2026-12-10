import { describe, expect, it } from '@jest/globals';

import { accountsAvailable, DEFAULT_API_URL, resolveApiUrl } from './config';

describe('resolveApiUrl', () => {
  it('defaults to the local wrangler dev', () => {
    expect(resolveApiUrl(undefined)).toBe(DEFAULT_API_URL);
    expect(resolveApiUrl('  ')).toBe('http://localhost:8787');
  });
  it('uses the variable without a trailing slash', () => {
    expect(resolveApiUrl('https://api.getkalk.app/')).toBe('https://api.getkalk.app');
  });
});

describe('accountsAvailable', () => {
  it('with an API URL there are accounts', () => {
    expect(accountsAvailable('https://kalk-api-test.example.workers.dev', false)).toBe(true);
  });
  it('a published build without an API URL has no accounts yet', () => {
    expect(accountsAvailable(undefined, false)).toBe(false);
    expect(accountsAvailable('  ', false)).toBe(false);
  });
  it('a development build uses the local wrangler dev', () => {
    expect(accountsAvailable(undefined, true)).toBe(true);
  });
});
