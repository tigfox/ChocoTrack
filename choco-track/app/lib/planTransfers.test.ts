import { planTransfers } from './planTransfers';
import type { ReportProduct } from '../shopify/trackedCatalog';

const W = 'W';
const M = 'M';
const product: ReportProduct = {
  id: 'p',
  title: 'Rum',
  truncated: false,
  variants: [
    { id: 'mini', productId: 'p', productTitle: 'Rum', title: 'Mini', sku: 'm', inventoryItemId: 'im', digest: null, targets: { [W]: { min: 0, max: 100 }, [M]: { min: 10, max: 30 } } },
    { id: 'full', productId: 'p', productTitle: 'Rum', title: 'Full', sku: 'f', inventoryItemId: 'if', digest: null, targets: {} },
  ],
};

describe('planTransfers and untracked variants', () => {
  it('leaves an untracked variant out, even though it has targets', () => {
    const levels = { mini: { [W]: { available: 80, incoming: 0 }, [M]: { available: 4, incoming: 0 } } };
    const off = { ...product, variants: [{ ...product.variants[0]!, untracked: true }, product.variants[1]!] };
    expect(planTransfers({ products: [off], levels, pending: {}, sourceIds: [W], locations: [{ id: W }, { id: M }] }).transfers).toEqual([]);
  });
});

describe('planTransfers', () => {
  it('plans for tracked variants only (those with targets)', () => {
    const levels = { mini: { [W]: { available: 80, incoming: 0 }, [M]: { available: 4, incoming: 0 } }, full: { [W]: { available: 80, incoming: 0 }, [M]: { available: 0, incoming: 0 } } };
    const plan = planTransfers({ products: [product], levels, pending: {}, sourceIds: [W], locations: [{ id: W }, { id: M }] });
    expect(plan.transfers).toEqual([{ originId: W, destinationId: M, lines: [{ variantId: 'mini', quantity: 26 }] }]);
  });

  it('ships each variant in the pack size of its group, and the default for the rest', () => {
    const levels = { mini: { [W]: { available: 900, incoming: 0 }, [M]: { available: 4, incoming: 0 } } };
    const wide = { ...product, variants: [{ ...product.variants[0]!, targets: { [W]: { min: 0, max: 1000 }, [M]: { min: 10, max: 330 } } }] };
    const plan = (packSizes: { defaultSize: number; groups: { size: number; variantIds: string[] }[] }) =>
      planTransfers({ products: [wide], levels, pending: {}, sourceIds: [W], locations: [{ id: W }, { id: M }], packSizes }).transfers[0]?.lines[0]?.quantity;
    expect(plan({ defaultSize: 5, groups: [{ size: 100, variantIds: ['mini'] }] })).toBe(300); // need 326
    expect(plan({ defaultSize: 5, groups: [{ size: 100, variantIds: ['other'] }] })).toBe(325);
    expect(plan({ defaultSize: 1, groups: [] })).toBe(326);
  });

  it('does not round when no pack sizes are given', () => {
    const levels = { mini: { [W]: { available: 80, incoming: 0 }, [M]: { available: 4, incoming: 0 } } };
    expect(planTransfers({ products: [product], levels, pending: {}, sourceIds: [W], locations: [{ id: W }, { id: M }] }).transfers[0]?.lines[0]?.quantity).toBe(26);
  });
});

describe('planTransfers with forecasts', () => {
  const levels = { mini: { [W]: { available: 80, incoming: 0 }, [M]: { available: 4, incoming: 0 } } };
  const base = { products: [product], levels, pending: {}, sourceIds: [W], locations: [{ id: W }, { id: M }] };
  it('aims for the maximum on the restock day, within one pack above the maximum on arrival', () => {
    const forecasts = { mini: { [M]: { weeklyAvg: 21, expected: 9, days: 3 } } };
    // have 4, 9 to sell: ideal 39, ceiling 31 (pack 1) -> 27 now, 22 on the restock day
    expect(planTransfers({ ...base, forecasts }).transfers).toEqual([
      { originId: W, destinationId: M, lines: [{ variantId: 'mini', quantity: 27, expectedSales: 9 }] },
    ]);
  });
  it('includes an item that is above its minimum now but expected to be below it by the restock day', () => {
    const forecasts = { mini: { [M]: { weeklyAvg: 21, expected: 9, days: 3 } } };
    const stocked = { mini: { [W]: { available: 80, incoming: 0 }, [M]: { available: 14, incoming: 0 } } };
    expect(planTransfers({ ...base, levels: stocked }).transfers).toEqual([]);
    expect(planTransfers({ ...base, levels: stocked, forecasts }).transfers[0]?.lines).toEqual([{ variantId: 'mini', quantity: 17, projected: true, expectedSales: 9 }]);
  });
  it('is the same as before when there are no forecasts', () => {
    expect(planTransfers({ ...base, forecasts: {} })).toEqual(planTransfers(base));
  });
});
