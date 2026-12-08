import { buildForecasts } from './forecast';
import { DEFAULT_PREDICTIVE } from './predictive';
import { DEFAULT_SIMULATION, parseSimulation, serializeSimulation, simulatedSales, validateSimulation, withoutAge, type SimulationSettings } from './simulation';
import type { TrackedVariant } from './tracking';

const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';
const variant = (id: string, productId: string, over: Partial<TrackedVariant> = {}): TrackedVariant => ({
  id, productId, productTitle: productId, title: 'V', sku: '', targets: { [L1]: { min: 5, max: 40 }, [L2]: { min: 2, max: 10 } }, ...over,
});
const on = (over: Partial<SimulationSettings> = {}): SimulationSettings => ({ ...DEFAULT_SIMULATION, enabled: true, ...over });

describe('validateSimulation', () => {
  it('accepts the defaults and whole percentages from 0 to 100', () => {
    expect(validateSimulation(DEFAULT_SIMULATION)).toBeUndefined();
    expect(validateSimulation(on({ defaultRate: 0, rates: { p: 100 } }))).toBeUndefined();
  });
  it.each([['default too high', { defaultRate: 101 }], ['default fractional', { defaultRate: 1.5 }], ['negative item rate', { rates: { p: -1 } }], ['item over 100', { rates: { p: 120 } }]])(
    'rejects %s',
    (_n, change) => expect(validateSimulation(on(change as Partial<SimulationSettings>))).toEqual(expect.any(String)),
  );
});

describe('parseSimulation', () => {
  it('falls back to the defaults for nothing, bad JSON or the wrong shape', () => {
    for (const raw of [undefined, '{nope', '[1]', 'null']) expect(parseSimulation(raw)).toEqual(DEFAULT_SIMULATION);
  });
  it('round-trips, and drops invalid rates and non-product keys', () => {
    const s = on({ defaultRate: 15, rates: { 'gid://shopify/Product/1': 90 } });
    expect(parseSimulation(serializeSimulation(s))).toEqual(s);
    const raw = JSON.stringify({ enabled: true, defaultRate: 'x', rates: { 'gid://shopify/Product/1': 50, 'gid://shopify/Product/2': 500, nope: 20 } });
    expect(parseSimulation(raw)).toEqual({ enabled: true, defaultRate: 15, rates: { 'gid://shopify/Product/1': 50 } });
  });
});

describe('simulatedSales', () => {
  it('sells a percentage of each location maximum every week, for the weeks asked', () => {
    // product a at 50%: 20 a week at L1 (max 40), 5 a week at L2 (max 10); over 4 weeks
    const sales = simulatedSales({ variants: [variant('va', 'a')], settings: on({ rates: { a: 50 } }), weeks: 4 });
    expect(sales).toEqual({ va: { [L1]: 80, [L2]: 20 } });
  });
  it('uses the default rate for products with no rate of their own, and 0 sells nothing', () => {
    const sales = simulatedSales({ variants: [variant('va', 'a'), variant('vb', 'b')], settings: on({ defaultRate: 15, rates: { b: 0 } }), weeks: 4 });
    expect(sales.va?.[L1]).toBe(24); // 15% of 40 = 6 a week
    expect(sales.vb).toEqual({ [L1]: 0, [L2]: 0 });
  });
  it('skips untracked variants and locations with no target', () => {
    const sales = simulatedSales({
      variants: [variant('va', 'a', { untracked: true }), variant('vb', 'b', { targets: { [L2]: { min: 1, max: 10 } } })],
      settings: on(), weeks: 4,
    });
    expect(sales).toEqual({ vb: { [L2]: 6 } });
  });
});

describe('withoutAge', () => {
  it('drops creation dates so a freshly imported store is not treated as new', () => {
    const [v] = withoutAge([variant('va', 'a', { createdAt: '2026-11-28T00:00:00Z' })]);
    expect(v).not.toHaveProperty('createdAt');
  });
  it('lets a forecast run on a variant created yesterday', () => {
    const now = new Date('2026-11-29T12:00:00Z');
    const young = variant('va', 'a', { createdAt: '2026-11-28T12:00:00Z' });
    const settings = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1] };
    const sales = simulatedSales({ variants: [young], settings: on({ rates: { a: 90 } }), weeks: 4 });
    expect(buildForecasts({ variants: [young], sales, settings, now, days: 5 })).toEqual({});
    expect(buildForecasts({ variants: withoutAge([young]), sales, settings, now, days: 5 }).va?.[L1]?.weeklyAvg).toBe(36);
  });
});
