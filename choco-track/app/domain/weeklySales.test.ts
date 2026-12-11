import { DEFAULT_PREDICTIVE } from './predictive';
import type { TrackedVariant } from './tracking';
import { formatWeekly, weeklySalesByVariant } from './weeklySales';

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
