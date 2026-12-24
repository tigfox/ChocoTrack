import { DEFAULT_PREDICTIVE } from './predictive';
import type { TrackedVariant } from './tracking';
import { formatWeekly, locationWeekly, weeklySalesByLocation, weeklySalesByVariant } from './weeklySales';

const NOW = new Date('2026-12-10T12:00:00Z');
const variant = (id: string, over: Partial<TrackedVariant> = {}): TrackedVariant => ({
  id, productId: 'p', productTitle: 'P', title: 'V', sku: '', targets: {}, ...over,
});
const S = DEFAULT_PREDICTIVE; // lookback 4, minimum history 2

describe('weeklySalesByVariant', () => {
  it('adds every location together and divides by the lookback', () => {
    const out = weeklySalesByVariant({ variants: [variant('a')], sales: { a: { L1: 20, L2: 8, L3: 4 } }, settings: S, now: NOW });
    expect(out).toEqual({ a: 8 });
  });
  it('counts a variant with no sales as zero', () => {
    expect(weeklySalesByVariant({ variants: [variant('a')], sales: {}, settings: S, now: NOW })).toEqual({ a: 0 });
  });
  it('averages a young variant over its exact age', () => {
    const created = new Date(NOW.getTime() - 14 * 86_400_000).toISOString(); // 2 weeks old
    const out = weeklySalesByVariant({ variants: [variant('a', { createdAt: created })], sales: { a: { L1: 10 } }, settings: S, now: NOW });
    expect(out).toEqual({ a: 5 });
  });
  it('averages over the weeks a cut-off read covered, when that is shorter than the lookback', () => {
    const out = weeklySalesByVariant({ variants: [variant('a')], sales: { a: { L1: 30 } }, settings: S, now: NOW, coveredWeeks: 3 });
    expect(out).toEqual({ a: 10 });
  });
  it('ignores a covered span longer than the variant history or the lookback', () => {
    const out = weeklySalesByVariant({ variants: [variant('a')], sales: { a: { L1: 20 } }, settings: S, now: NOW, coveredWeeks: 9 });
    expect(out).toEqual({ a: 5 });
  });
  it('gives no estimate when the cut-off read covered less than the minimum history', () => {
    expect(weeklySalesByVariant({ variants: [variant('a')], sales: { a: { L1: 20 } }, settings: S, now: NOW, coveredWeeks: 1 })).toEqual({ a: undefined });
  });
  it('gives no estimate under the minimum history', () => {
    const created = new Date(NOW.getTime() - 7 * 86_400_000).toISOString(); // 1 week old, minimum is 2
    const out = weeklySalesByVariant({ variants: [variant('a', { createdAt: created })], sales: { a: { L1: 10 } }, settings: S, now: NOW });
    expect(out).toEqual({ a: undefined });
    expect('a' in out).toBe(true);
  });
  it('skips untracked variants', () => {
    const out = weeklySalesByVariant({ variants: [variant('a', { untracked: true })], sales: { a: { L1: 9 } }, settings: S, now: NOW });
    expect(out).toEqual({});
  });
  it('does not change its inputs', () => {
    const sales = { a: { L1: 4 } };
    const frozen = Object.freeze({ a: Object.freeze({ L1: 4 }) });
    expect(() => weeklySalesByVariant({ variants: [variant('a')], sales: frozen, settings: S, now: NOW })).not.toThrow();
    expect(sales).toEqual({ a: { L1: 4 } });
  });
});

describe('formatWeekly', () => {
  it('shows a dash when there is no estimate', () => {
    expect(formatWeekly(undefined)).toBe('-');
  });
  it('shows zero plainly', () => {
    expect(formatWeekly(0)).toBe('0/wk');
  });
  it('shows a small non-zero value as under one', () => {
    expect(formatWeekly(0.2)).toBe('<1/wk');
    expect(formatWeekly(0.49)).toBe('<1/wk');
  });
  it('rounds to a whole number', () => {
    expect(formatWeekly(0.5)).toBe('≈1/wk');
    expect(formatWeekly(12.4)).toBe('≈12/wk');
    expect(formatWeekly(12.5)).toBe('≈13/wk');
  });
});

describe('weeklySalesByLocation', () => {
  const byLoc = (over: Partial<Parameters<typeof weeklySalesByLocation>[0]> = {}) =>
    weeklySalesByLocation({ variants: [variant('a')], sales: { a: { L1: 20, L2: 8, L3: 4 } }, settings: S, now: NOW, ...over });

  it('divides each location by the lookback', () => {
    expect(byLoc()).toEqual({ a: { L1: 5, L2: 2, L3: 1 } });
  });
  it('adds up to the per-item figure', () => {
    const total = weeklySalesByVariant({ variants: [variant('a')], sales: { a: { L1: 20, L2: 8, L3: 4 } }, settings: S, now: NOW }).a ?? NaN;
    const parts = Object.values(byLoc().a ?? {}).reduce((n, v) => n + v, 0);
    expect(parts).toBeCloseTo(total, 10);
  });
  it('leaves out a location with no sales', () => {
    expect(byLoc({ sales: { a: { L1: 8, L2: 0 } } })).toEqual({ a: { L1: 2 } });
  });
  it('gives a variant with no sales an empty entry (it still has an estimate)', () => {
    expect(byLoc({ sales: {} })).toEqual({ a: {} });
  });
  it('adds up to the per-item figure unless a location had net returns, which count as zero at that location only', () => {
    const sales = { a: { L1: 10, L2: -2 } };
    expect(weeklySalesByVariant({ variants: [variant('a')], sales, settings: S, now: NOW })).toEqual({ a: 2 }); // (10 - 2) / 4
    expect(byLoc({ sales })).toEqual({ a: { L1: 2.5 } }); // the same rule as Suggest transfers: max(0, units) / weeks
  });
  it('counts net returns as zero, never negative', () => {
    expect(byLoc({ sales: { a: { L1: -3, L2: 4 } } })).toEqual({ a: { L2: 1 } });
  });
  it('averages a young variant over its exact age', () => {
    const created = new Date(NOW.getTime() - 14 * 86_400_000).toISOString(); // 2 weeks old
    expect(byLoc({ variants: [variant('a', { createdAt: created })], sales: { a: { L1: 10 } } })).toEqual({ a: { L1: 5 } });
  });
  it('averages over the weeks a cut-off read covered', () => {
    expect(byLoc({ sales: { a: { L1: 30 } }, coveredWeeks: 3 })).toEqual({ a: { L1: 10 } });
  });
  it('gives an empty entry under the minimum history', () => {
    const created = new Date(NOW.getTime() - 7 * 86_400_000).toISOString(); // 1 week old, minimum is 2
    expect(byLoc({ variants: [variant('a', { createdAt: created })], sales: { a: { L1: 10 } } })).toEqual({ a: {} });
  });
  it('skips untracked variants', () => {
    expect(byLoc({ variants: [variant('a', { untracked: true })] })).toEqual({});
  });
  it('does not change its inputs', () => {
    const frozen = Object.freeze({ a: Object.freeze({ L1: 4 }) });
    expect(() => byLoc({ sales: frozen })).not.toThrow();
  });
});

describe('locationWeekly', () => {
  const weekly = { a: 8, young: undefined, none: 0 };
  const byLocation = { a: { L1: 5, L2: 2 }, young: {}, none: {} };
  it('gives the location figure', () => {
    expect(locationWeekly(weekly, byLocation, 'a', 'L1')).toBe(5);
  });
  it('gives zero for a location with no sales when the item has an estimate', () => {
    expect(locationWeekly(weekly, byLocation, 'a', 'L9')).toBe(0);
    expect(locationWeekly(weekly, byLocation, 'none', 'L1')).toBe(0);
  });
  it('gives no estimate when the item has too little history', () => {
    expect(locationWeekly(weekly, byLocation, 'young', 'L1')).toBeUndefined();
  });
  it('gives no estimate for an item the read did not cover', () => {
    expect(locationWeekly(weekly, byLocation, 'other', 'L1')).toBeUndefined();
  });
});
