import { loadSales, tallySales, type OrderNode } from './salesHistory';
import { ShopifyApiError } from './errors';
import { routedClient } from './routedClient';

const V1 = 'gid://shopify/ProductVariant/1';
const V2 = 'gid://shopify/ProductVariant/2';
const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';
const NOW = new Date('2026-11-29T12:00:00Z');

const fulfillment = (location: string | null, lines: Array<[string | null, number]>, status = 'SUCCESS') => ({
  status,
  location: location ? { id: location } : null,
  fulfillmentLineItems: { nodes: lines.map(([variant, quantity]) => ({ quantity, lineItem: { variant: variant ? { id: variant } : null } })) },
});
const refund = (lines: Array<[string, number, string | null, string]>) => ({
  refundLineItems: {
    nodes: lines.map(([variant, quantity, location, restockType]) => ({ quantity, restockType, location: location ? { id: location } : null, lineItem: { variant: { id: variant } } })),
  },
});
const order = (over: Partial<OrderNode> = {}): OrderNode => ({ cancelledAt: null, fulfillments: [], refunds: [], ...over });

describe('tallySales', () => {
  it('adds the units each fulfillment shipped, per variant and location', () => {
    const sales = tallySales([
      order({ fulfillments: [fulfillment(L1, [[V1, 3], [V2, 1]])] }),
      order({ fulfillments: [fulfillment(L1, [[V1, 2]]), fulfillment(L2, [[V1, 4]])] }),
    ]);
    expect(sales).toEqual({ [V1]: { [L1]: 5, [L2]: 4 }, [V2]: { [L1]: 1 } });
  });
  it('skips cancelled orders, failed fulfillments, custom items and fulfillments with no location', () => {
    const sales = tallySales([
      order({ cancelledAt: '2026-11-28T00:00:00Z', fulfillments: [fulfillment(L1, [[V1, 9]])] }),
      order({ fulfillments: [fulfillment(L1, [[V1, 9]], 'CANCELLED'), fulfillment(L1, [[null, 9]]), fulfillment(null, [[V1, 9]])] }),
    ]);
    expect(sales).toEqual({});
  });
  it('subtracts returns at the location they were restocked to, but not refunds that kept the stock gone or cancelled items that never shipped', () => {
    const sales = tallySales([
      order({
        fulfillments: [fulfillment(L1, [[V1, 5]])],
        refunds: [refund([[V1, 2, L1, 'RETURN'], [V1, 1, L1, 'NO_RESTOCK'], [V1, 1, L1, 'CANCEL'], [V1, 1, null, 'RETURN']])],
      }),
    ]);
    expect(sales).toEqual({ [V1]: { [L1]: 3 } });
  });
  it('never goes below zero when a return lands where nothing was sold', () => {
    const sales = tallySales([order({ fulfillments: [fulfillment(L1, [[V1, 1]])], refunds: [refund([[V1, 3, L1, 'RETURN'], [V2, 1, L2, 'RETURN']])] })]);
    expect(sales).toEqual({ [V1]: { [L1]: 0 } });
  });
});

const page = (orders: OrderNode[], next?: string) => ({
  orders: { nodes: orders, pageInfo: { hasNextPage: next !== undefined, endCursor: next ?? null } },
});

describe('loadSales', () => {
  it('asks for orders created in the lookback window and totals every page', async () => {
    const client = routedClient({
      'query SalesHistory': (v: Record<string, unknown> | undefined) =>
        v?.after ? page([order({ fulfillments: [fulfillment(L1, [[V1, 2]])] })]) : page([order({ fulfillments: [fulfillment(L1, [[V1, 3]])] })], 'c1'),
    });
    const result = await loadSales(client, { now: NOW, weeks: 4 });
    expect(result).toEqual({ ok: true, sales: { [V1]: { [L1]: 5 } }, truncated: false });
    expect(result).not.toHaveProperty('coveredSince');
    expect(client.calls).toHaveLength(2);
    expect(client.calls[0]?.variables?.query).toBe('created_at:>=2026-11-01T12:00:00.000Z AND (fulfillment_status:shipped OR fulfillment_status:partial)');
    expect(client.calls[1]?.variables?.after).toBe('c1');
  });
  it('asks for the newest orders first, so a read that stops early keeps the most recent', async () => {
    const client = routedClient({ 'query SalesHistory': page([]) });
    await loadSales(client, { now: NOW, weeks: 4 });
    expect(client.calls[0]?.query).toMatch(/sortKey: CREATED_AT, reverse: true/);
  });
  it('stops at the page limit and says the count may be short', async () => {
    const client = routedClient({ 'query SalesHistory': () => page([order({ fulfillments: [fulfillment(L1, [[V1, 1]])] })], 'more') });
    const result = await loadSales(client, { now: NOW, weeks: 4 });
    expect(result).toMatchObject({ ok: true, truncated: true });
    expect(client.calls.length).toBeLessThanOrEqual(40);
  });
  it('only asks for orders that have shipped something (fully or partly), since nothing else counts', async () => {
    const client = routedClient({ 'query SalesHistory': page([]) });
    await loadSales(client, { now: NOW, weeks: 4 });
    expect(String(client.calls[0]?.variables?.query)).toMatch(/fulfillment_status:shipped OR fulfillment_status:partial/);
  });
  it('reads when each order was created, so a cut-off read can say how far back it got', async () => {
    const client = routedClient({ 'query SalesHistory': page([]) });
    await loadSales(client, { now: NOW, weeks: 4 });
    expect(client.calls[0]?.query).toMatch(/createdAt/);
  });
  it('says how far back a cut-off read got: the oldest order it read', async () => {
    let n = 0;
    const client = routedClient({
      'query SalesHistory': () => page([order({ createdAt: new Date(NOW.getTime() - ++n * 86_400_000).toISOString() })], 'more'),
    });
    const result = await loadSales(client, { now: NOW, weeks: 4 });
    expect(result).toMatchObject({ ok: true, truncated: true });
    expect(result.ok && result.coveredSince).toBe(new Date(NOW.getTime() - 40 * 86_400_000).toISOString());
  });
  it('has no coveredSince for a cut-off read whose orders carry no date', async () => {
    const result = await loadSales(routedClient({ 'query SalesHistory': () => page([order()], 'more') }), { now: NOW, weeks: 4 });
    expect(result.ok && result.coveredSince).toBeUndefined();
  });
  it('reports a missing permission without throwing', async () => {
    const client = routedClient({ 'query SalesHistory': new ShopifyApiError('Access denied for orders field. Required access: read_orders') });
    const result = await loadSales(client, { now: NOW, weeks: 4 });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ message: expect.stringContaining('permission') });
  });
  it('reports any other failure without throwing', async () => {
    const client = routedClient({ 'query SalesHistory': new Error('boom') });
    expect(await loadSales(client, { now: NOW, weeks: 4 })).toMatchObject({ ok: false });
  });
});
