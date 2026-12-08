import { loadTimeZone } from './shopTimeZone';
import { routedClient } from './routedClient';

describe('loadTimeZone', () => {
  it('returns the store time zone', async () => {
    expect(await loadTimeZone(routedClient({ 'query ShopTimeZone': { shop: { ianaTimezone: 'America/New_York' } } }))).toBe('America/New_York');
  });
  it('falls back to UTC when there is none or it cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await loadTimeZone(routedClient({ 'query ShopTimeZone': { shop: { ianaTimezone: null } } }))).toBe('UTC');
    expect(await loadTimeZone(routedClient({ 'query ShopTimeZone': new Error('boom') }))).toBe('UTC');
    vi.restoreAllMocks();
  });
});
