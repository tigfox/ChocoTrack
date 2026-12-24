import { describe, expect, it } from 'vitest';
import { actionOrigins, PRODUCTION_HOST } from './actionOrigins';

describe('actionOrigins', () => {
  it('always allows the production host', () => {
    expect(actionOrigins({})).toEqual([PRODUCTION_HOST]);
    expect(PRODUCTION_HOST).toBe('chocotrack.franson.nyc');
  });

  it('adds the host of SHOPIFY_APP_URL (the dev tunnel) and nothing broader', () => {
    const result = actionOrigins({ SHOPIFY_APP_URL: 'https://some-words.trycloudflare.com' });
    expect(result).toEqual([PRODUCTION_HOST, 'some-words.trycloudflare.com']);
    expect(result.some((o) => o.includes('*'))).toBe(false);
  });

  it('does not repeat the production host', () => {
    expect(actionOrigins({ SHOPIFY_APP_URL: `https://${PRODUCTION_HOST}` })).toEqual([PRODUCTION_HOST]);
  });

  it('ignores a missing, empty or malformed SHOPIFY_APP_URL', () => {
    expect(actionOrigins({ SHOPIFY_APP_URL: '' })).toEqual([PRODUCTION_HOST]);
    expect(actionOrigins({ SHOPIFY_APP_URL: 'not a url' })).toEqual([PRODUCTION_HOST]);
  });
});
