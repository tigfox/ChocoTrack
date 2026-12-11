import { DEFAULT_PREDICTIVE } from '../domain/predictive';
import type { TrackedVariant } from '../domain/tracking';
import { ShopifyApiError } from './errors';
import { loadForecasts } from './loadForecasts';
import { routedClient } from './routedClient';

const L1 = 'gid://shopify/Location/1';
const NOW = new Date('2026-11-29T12:00:00Z');
const on = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1] };
const variant: TrackedVariant = { id: 'gid://shopify/ProductVariant/1', productId: 'p', productTitle: 'P', title: 'V', sku: '', targets: { [L1]: { min: 2, max: 12 } } };
const order = { cancelledAt: null, refunds: [], fulfillments: [{ status: 'SUCCESS', location: { id: L1 }, fulfillmentLineItems: { nodes: [{ quantity: 40, lineItem: { variant: { id: variant.id } } }] } }] };
const zone = { 'query ShopTimeZone': { shop: { ianaTimezone: 'UTC' } } };
const page = (hasNextPage = false) => ({ orders: { nodes: [order], pageInfo: { hasNextPage, endCursor: 'c' } } });

describe('loadForecasts', () => {
  it('reads nothing when it is off everywhere or nothing is tracked', async () => {
    const client = routedClient({});
    expect(await loadForecasts(client, [variant], DEFAULT_PREDICTIVE, NOW)).toEqual({ forecasts: {} });
    expect(await loadForecasts(client, [], on, NOW)).toEqual({ forecasts: {} });
    expect(client.calls).toHaveLength(0);
  });
  it('reads the time zone and the orders at the same time', async () => {
    const order: string[] = [];
    const client = routedClient({
      'query ShopTimeZone': () => (order.push('zone'), { shop: { ianaTimezone: 'UTC' } }),
      'query SalesHistory': () => (order.push('sales'), page()),
    });
    await loadForecasts(client, [variant], on, NOW);
    expect(order.sort()).toEqual(['sales', 'zone']);
    expect(client.calls.map((c) => c.query.includes('ShopTimeZone')).indexOf(true)).toBeLessThan(2); // both were sent before either was awaited
  });
  it('turns sales into forecasts', async () => {
    const client = routedClient({ ...zone, 'query SalesHistory': page() });
    expect(await loadForecasts(client, [variant], on, NOW)).toEqual({ forecasts: { [variant.id]: { [L1]: { weeklyAvg: 10, expected: 8, days: 5 } } } });
  });
  it('forecasts from the weeks a cut-off read covered, and says so', async () => {
    const dated = { ...order, createdAt: new Date(NOW.getTime() - 14 * 86_400_000).toISOString() };
    const client = routedClient({ ...zone, 'query SalesHistory': () => ({ orders: { nodes: [dated], pageInfo: { hasNextPage: true, endCursor: 'c' } } }) });
    const result = await loadForecasts(client, [variant], on, NOW);
    expect(result.forecasts[variant.id]?.[L1]?.weeklyAvg).toBe((200 * 40) / 2); // 200 pages (the safety ceiling) of 40 units over 2 weeks
    expect(result.note).toMatch(/14 days/);
  });
  it('says so when the orders read may be short', async () => {
    const client = routedClient({ ...zone, 'query SalesHistory': page(true) });
    const result = await loadForecasts(client, [variant], on, NOW);
    expect(result.note).toMatch(/could not read the whole period/);
    expect(Object.keys(result.forecasts)).toHaveLength(1);
  });
  it('says when Shopify slowed a complete read', async () => {
    let n = 0;
    const client = routedClient({ ...zone, 'query SalesHistory': () => (++n === 1 ? new ShopifyApiError('Throttled') : page()) });
    const result = await loadForecasts(client, [variant], on, NOW, undefined, { sleep: async () => undefined });
    expect(result.note).toMatch(/rate limit slowed the order read/);
    expect(result.forecasts[variant.id]?.[L1]?.weeklyAvg).toBe(10);
  });
  it('falls back to no forecasts, with a note, when sales cannot be read', async () => {
    const client = routedClient({ ...zone, 'query SalesHistory': new ShopifyApiError('Access denied for orders field') });
    const result = await loadForecasts(client, [variant], on, NOW);
    expect(result.forecasts).toEqual({});
    expect(result.note).toMatch(/plain minimums and maximums/);
    expect(result.note).toMatch(/permission/);
  });
  it('counts the days to the restock day in the store time zone', async () => {
    const sunday = new Date('2026-11-29T12:00:00Z');
    const result = await loadForecasts(routedClient({ ...zone, 'query SalesHistory': page() }), [variant], { ...on, restockDay: 1 }, sunday);
    expect(result.forecasts[variant.id]?.[L1]?.days).toBe(1); // Sunday to Monday
    const ny = { 'query ShopTimeZone': { shop: { ianaTimezone: 'America/New_York' } }, 'query SalesHistory': page() };
    const late = new Date('2026-12-05T02:00:00Z'); // Friday evening in New York
    expect((await loadForecasts(routedClient(ny), [variant], on, late)).forecasts[variant.id]?.[L1]?.days).toBe(7);
  });

  describe('simulated sales', () => {
    const sim = { enabled: true, defaultRate: 15, rates: { p: 90 } };
    const young: TrackedVariant = { ...variant, createdAt: '2026-11-28T12:00:00Z' };
    it('replaces the sales read, ignores how new the variants are, and says so', async () => {
      const client = routedClient({ ...zone });
      const result = await loadForecasts(client, [young], on, NOW, sim);
      expect(client.calls.every((c) => c.query.includes('ShopTimeZone'))).toBe(true); // no orders are read
      expect(result.forecasts[variant.id]?.[L1]).toEqual({ weeklyAvg: 10.75, expected: 8, days: 5 }); // 90% of 12 over 4 weeks is 43.2, rounded to 43 units; 10.75 a week for 5 days
      expect(result.note).toMatch(/Simulated sales are on/);
    });
    it('uses the default rate for a product with none, which stays at the plain maximum at 15%', async () => {
      const result = await loadForecasts(routedClient({ ...zone }), [young], on, NOW, { ...sim, rates: {} });
      expect(result.forecasts[variant.id]?.[L1]).toEqual({ weeklyAvg: 1.75, expected: 2, days: 5 }); // 15% of 12 = 1.8, 7 units over 4 weeks
    });
    it('does nothing while switched off, or while Predictive Inventory is off, and reads real sales as usual', async () => {
      const client = routedClient({ ...zone, 'query SalesHistory': page() });
      expect((await loadForecasts(client, [variant], on, NOW, { ...sim, enabled: false })).note).toBeUndefined();
      expect(client.calls.some((c) => c.query.includes('SalesHistory'))).toBe(true);
      expect(await loadForecasts(routedClient({}), [variant], DEFAULT_PREDICTIVE, NOW, sim)).toEqual({ forecasts: {} });
    });
  });
});
