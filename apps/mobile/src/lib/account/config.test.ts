import { describe, expect, it } from '@jest/globals';

import {
  accountsAvailable,
  DEFAULT_API_URL,
  DEFAULT_SITE_URL,
  phoneLocale,
  resolveApiUrl,
  resolveSiteUrl,
} from './config';

describe('resolveApiUrl', () => {
  it('defaults to the local wrangler dev', () => {
    expect(resolveApiUrl(undefined)).toBe(DEFAULT_API_URL);
    expect(resolveApiUrl('  ')).toBe('http://localhost:8787');
  });
  it('uses the variable without a trailing slash', () => {
    expect(resolveApiUrl('https://api.example.test/')).toBe('https://api.example.test');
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

describe('resolveSiteUrl', () => {
  it('defaults to the configured domain and drops a trailing slash', () => {
    expect(resolveSiteUrl(undefined)).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl('https://site.example.test/')).toBe('https://site.example.test');
  });
});

describe('phoneLocale', () => {
  it.each([
    ['en-US', 'en'],
    ['en', 'en'],
    ['es-AR', 'es'],
    ['pt-BR', 'es'],
    ['', 'es'],
  ])('%s → %s', (tag, locale) => {
    expect(phoneLocale(tag)).toBe(locale);
  });
});
