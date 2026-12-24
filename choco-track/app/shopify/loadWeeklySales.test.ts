import { DEFAULT_PREDICTIVE } from '../domain/predictive';
import type { TrackedVariant } from '../domain/tracking';
import { ShopifyApiError } from './errors';
import { loadWeeklySales } from './loadWeeklySales';
import { routedClient } from './routedClient';

const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';
const NOW = new Date('2026-12-10T12:00:00Z');
const variant: TrackedVariant = { id: 'gid://shopify/ProductVariant/1', productId: 'p', productTitle: 'P', title: 'V', sku: '', targets: { [L1]: { min: 2, max: 12 } } };
const line = (location: string, quantity: number) => ({ status: 'SUCCESS', location: { id: location }, fulfillmentLineItems: { nodes: [{ quantity, lineItem: { variant: { id: variant.id } } }] } });
const order = { cancelledAt: null, refunds: [], fulfillments: [line(L1, 24), line(L2, 8)] };
const page = (hasNextPage = false) => ({ orders: { nodes: [order], pageInfo: { hasNextPage, endCursor: 'c' } } });

describe('loadWeeklySales', () => {
  it('reads nothing when nothing is tracked', async () => {
    const client = routedClient({});
    expect(await loadWeeklySales(client, [], DEFAULT_PREDICTIVE, NOW)).toEqual({ weekly: {}, byLocation: {} });
    expect(client.calls).toHaveLength(0);
  });
  it('averages sales from every location over the lookback, with Predictive Inventory off', async () => {
    const client = routedClient({ 'query SalesHistory': page() });
    expect(DEFAULT_PREDICTIVE.enabledLocationIds).toEqual([]);
    expect(await loadWeeklySales(client, [variant], DEFAULT_PREDICTIVE, NOW)).toEqual({ weekly: { [variant.id]: 8 }, byLocation: { [variant.id]: { [L1]: 6, [L2]: 2 } } });
  });
  it('uses the lookback weeks from the settings', async () => {
    const client = routedClient({ 'query SalesHistory': page() });
    const out = await loadWeeklySales(client, [variant], { ...DEFAULT_PREDICTIVE, lookbackWeeks: 8 }, NOW);
    expect(out.weekly[variant.id]).toBe(4);
  });
  it('averages a cut-off read over the days it covered, and says so', async () => {
    // every page carries 32 units, 200 pages (the safety ceiling); the oldest order read is 14 days back, so 2 weeks were covered
    const dated = { ...order, createdAt: new Date(NOW.getTime() - 14 * 86_400_000).toISOString() };
    const client = routedClient({ 'query SalesHistory': () => ({ orders: { nodes: [dated], pageInfo: { hasNextPage: true, endCursor: 'c' } } }) });
    const out = await loadWeeklySales(client, [variant], DEFAULT_PREDICTIVE, NOW);
    expect(out.weekly[variant.id]).toBe((200 * 32) / 2);
    expect(out.note).toMatch(/14 days/);
    expect(out.byLocation[variant.id]?.[L1]).toBe((200 * 24) / 2);
  });
  it('says so when the orders read may be short', async () => {
    const out = await loadWeeklySales(routedClient({ 'query SalesHistory': page(true) }), [variant], DEFAULT_PREDICTIVE, NOW);
    expect(out.note).toMatch(/could not read the whole period/);
    expect(Object.keys(out.weekly)).toEqual([variant.id]);
  });
  it('says when Shopify slowed a complete read', async () => {
    let n = 0;
    const client = routedClient({ 'query SalesHistory': () => (++n === 1 ? new ShopifyApiError('Throttled') : page()) });
    const out = await loadWeeklySales(client, [variant], DEFAULT_PREDICTIVE, NOW, undefined, { sleep: async () => undefined });
    expect(out.note).toMatch(/rate limit slowed the order read/);
    expect(out.weekly[variant.id]).toBe(8);
  });
  it('gives no numbers, with a message, when sales cannot be read', async () => {
    const client = routedClient({ 'query SalesHistory': new ShopifyApiError('Access denied for orders field') });
    const out = await loadWeeklySales(client, [variant], DEFAULT_PREDICTIVE, NOW);
    expect(out.weekly).toEqual({});
    expect(out.byLocation).toEqual({});
    expect(out.failed).toBe(true);
    expect(out.note).toMatch(/Weekly sales could not be read/);
    expect(out.note).toMatch(/permission/);
  });

  describe('simulated sales', () => {
    const sim = { enabled: true, defaultRate: 50, rates: {} };
    it('replaces the orders read and says so', async () => {
      const client = routedClient({});
      const out = await loadWeeklySales(client, [variant], DEFAULT_PREDICTIVE, NOW, sim);
      expect(out.weekly[variant.id]).toBe(6); // 50% of a maximum of 12
      expect(out.note).toMatch(/Simulated sales/);
      expect(out.byLocation[variant.id]).toEqual({ [L1]: 6 }); // the simulated rate applies at each location with a target
      expect(client.calls).toHaveLength(0);
    });
    it('ignores how new a variant is', async () => {
      const young = { ...variant, createdAt: '2026-12-09T12:00:00Z' };
      expect((await loadWeeklySales(routedClient({}), [young], DEFAULT_PREDICTIVE, NOW, sim)).weekly[variant.id]).toBe(6);
    });
    it('reads real orders when it is switched off', async () => {
      const out = await loadWeeklySales(routedClient({ 'query SalesHistory': page() }), [variant], DEFAULT_PREDICTIVE, NOW, { ...sim, enabled: false });
      expect(out).toEqual({ weekly: { [variant.id]: 8 }, byLocation: { [variant.id]: { [L1]: 6, [L2]: 2 } } });
    });
  });
});
