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
const page = (hasNextPage = false) => ({ orders: { nodes: [order], pageInfo: { hasNextPage, endCursor: 'c' } } });

describe('loadForecasts', () => {
  it('reads nothing when it is off everywhere or nothing is tracked', async () => {
    const client = routedClient({});
    expect(await loadForecasts(client, [variant], DEFAULT_PREDICTIVE, NOW)).toEqual({ forecasts: {} });
    expect(await loadForecasts(client, [], on, NOW)).toEqual({ forecasts: {} });
    expect(client.calls).toHaveLength(0);
  });
  it('turns sales into forecasts', async () => {
    const client = routedClient({ 'query SalesHistory': page() });
    expect(await loadForecasts(client, [variant], on, NOW)).toEqual({ forecasts: { [variant.id]: { [L1]: { weeklyAvg: 10, orderUpTo: 20 } } } });
  });
  it('says so when the orders read may be short', async () => {
    const client = routedClient({ 'query SalesHistory': page(true) });
    const result = await loadForecasts(client, [variant], on, NOW);
    expect(result.note).toMatch(/most recent orders/);
    expect(Object.keys(result.forecasts)).toHaveLength(1);
  });
  it('falls back to no forecasts, with a note, when sales cannot be read', async () => {
    const client = routedClient({ 'query SalesHistory': new ShopifyApiError('Access denied for orders field') });
    const result = await loadForecasts(client, [variant], on, NOW);
    expect(result.forecasts).toEqual({});
    expect(result.note).toMatch(/plain maximums/);
    expect(result.note).toMatch(/permission/);
  });
  describe('simulated sales', () => {
    const sim = { enabled: true, defaultRate: 15, rates: { p: 90 } };
    const young: TrackedVariant = { ...variant, createdAt: '2026-11-28T12:00:00Z' };
    it('replaces the sales read, ignores how new the variants are, and says so', async () => {
      const client = routedClient({});
      const result = await loadForecasts(client, [young], on, NOW, sim);
      expect(client.calls).toHaveLength(0);
      expect(result.forecasts[variant.id]?.[L1]).toEqual({ weeklyAvg: 10.75, orderUpTo: 22 }); // 90% of 12 over 4 weeks is 43.2, rounded to 43 units; cover 2 weeks is 22, within the 2x cap of 24
      expect(result.note).toMatch(/Simulated sales are on/);
    });
    it('uses the default rate for a product with none, which stays at the plain maximum at 15%', async () => {
      const result = await loadForecasts(routedClient({}), [young], on, NOW, { ...sim, rates: {} });
      expect(result.forecasts[variant.id]?.[L1]?.orderUpTo).toBe(12);
    });
    it('does nothing while switched off, or while Predictive Inventory is off, and reads real sales as usual', async () => {
      const client = routedClient({ 'query SalesHistory': page() });
      expect((await loadForecasts(client, [variant], on, NOW, { ...sim, enabled: false })).note).toBeUndefined();
      expect(client.calls).toHaveLength(1);
      expect(await loadForecasts(routedClient({}), [variant], DEFAULT_PREDICTIVE, NOW, sim)).toEqual({ forecasts: {} });
    });
  });
});
