import { buildForecasts, forecastFor, historyWeeks, orderUpToFrom } from './forecast';
import { DEFAULT_PREDICTIVE, type PredictiveSettings } from './predictive';
import type { TrackedVariant } from './tracking';

const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';
const NOW = new Date('2026-11-29T12:00:00Z');
const S: PredictiveSettings = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1] };

describe('historyWeeks', () => {
  it('is the lookback when the age is unknown or long enough', () => {
    expect(historyWeeks(undefined, NOW, 4)).toBe(4);
    expect(historyWeeks('2026-01-01T00:00:00Z', NOW, 4)).toBe(4);
  });
  it('is the whole weeks the item has existed when that is shorter', () => {
    expect(historyWeeks('2026-11-12T12:00:00Z', NOW, 4)).toBe(2); // 17 days
    expect(historyWeeks('2026-11-28T12:00:00Z', NOW, 4)).toBe(0);
  });
  it('treats a future or unreadable date as no history', () => {
    expect(historyWeeks('2027-01-01T00:00:00Z', NOW, 4)).toBe(0);
    expect(historyWeeks('garbage', NOW, 4)).toBe(0);
  });
});

describe('forecastFor', () => {
  it('averages the units over the weeks and raises the level to cover the weeks ahead', () => {
    // 40 units over 4 weeks = 10 a week; 2 weeks cover = 20, above a max of 12
    expect(forecastFor({ units: 40, weeks: 4, max: 12, settings: S })).toEqual({ weeklyAvg: 10, orderUpTo: 20 });
  });
  it('never goes below the maximum', () => {
    expect(forecastFor({ units: 4, weeks: 4, max: 12, settings: S })).toEqual({ weeklyAvg: 1, orderUpTo: 12 });
    expect(forecastFor({ units: 0, weeks: 4, max: 12, settings: S })).toEqual({ weeklyAvg: 0, orderUpTo: 12 });
  });
  it('applies the safety factor and rounds up to whole units', () => {
    expect(forecastFor({ units: 9, weeks: 4, max: 1, settings: { ...S, safetyFactor: 1.5, coverWeeks: 2, capMultiple: 10 } })?.orderUpTo).toBe(7); // 2.25*2*1.5=6.75
  });
  it('is capped at a multiple of the maximum', () => {
    expect(forecastFor({ units: 400, weeks: 4, max: 12, settings: S })?.orderUpTo).toBe(24);
    expect(forecastFor({ units: 400, weeks: 4, max: 12, settings: { ...S, capMultiple: 1 } })?.orderUpTo).toBe(12);
    expect(forecastFor({ units: 400, weeks: 4, max: 5, settings: { ...S, capMultiple: 1.5 } })?.orderUpTo).toBe(7);
  });
  it('gives nothing with too little history', () => {
    expect(forecastFor({ units: 40, weeks: 1, max: 12, settings: S })).toBeUndefined();
    expect(forecastFor({ units: 40, weeks: 0, max: 12, settings: S })).toBeUndefined();
  });
  it('does not round up for floating point noise', () => {
    expect(forecastFor({ units: 3, weeks: 3, max: 1, settings: { ...S, coverWeeks: 3, lookbackWeeks: 3, minHistoryWeeks: 1, capMultiple: 5 } })?.orderUpTo).toBe(3);
  });
});

const variant = (id: string, over: Partial<TrackedVariant> = {}): TrackedVariant => ({
  id, productId: 'p', productTitle: 'P', title: 'V', sku: '', targets: { [L1]: { min: 2, max: 12 }, [L2]: { min: 2, max: 12 } }, ...over,
});

describe('buildForecasts', () => {
  const sales = { v1: { [L1]: 40, [L2]: 40 } };
  it('forecasts only enabled locations that have a target', () => {
    const f = buildForecasts({ variants: [variant('v1')], sales, settings: S, now: NOW });
    expect(f).toEqual({ v1: { [L1]: { weeklyAvg: 10, orderUpTo: 20 } } });
  });
  it('skips untracked variants and variants without a target at the location', () => {
    const f = buildForecasts({
      variants: [variant('v1', { untracked: true }), variant('v2', { targets: { [L2]: { min: 1, max: 2 } } })],
      sales: { v1: { [L1]: 40 }, v2: { [L1]: 40 } }, settings: S, now: NOW,
    });
    expect(f).toEqual({});
  });
  it('treats no recorded sales as zero sales', () => {
    expect(buildForecasts({ variants: [variant('v9')], sales: {}, settings: S, now: NOW })).toEqual({ v9: { [L1]: { weeklyAvg: 0, orderUpTo: 12 } } });
  });
  it('uses the item age to shorten the window and to withhold a forecast', () => {
    const young = variant('v1', { createdAt: '2026-11-12T12:00:00Z' }); // 2 weeks
    expect(buildForecasts({ variants: [young], sales, settings: S, now: NOW }).v1?.[L1]).toEqual({ weeklyAvg: 20, orderUpTo: 24 });
    const newborn = variant('v1', { createdAt: '2026-11-25T12:00:00Z' });
    expect(buildForecasts({ variants: [newborn], sales, settings: S, now: NOW })).toEqual({});
  });
  it('gives nothing when no location is enabled', () => {
    expect(buildForecasts({ variants: [variant('v1')], sales, settings: DEFAULT_PREDICTIVE, now: NOW })).toEqual({});
  });
});

describe('orderUpToFrom', () => {
  it('looks a level up by variant and location', () => {
    const lookup = orderUpToFrom({ v1: { [L1]: { weeklyAvg: 10, orderUpTo: 20 } } });
    expect(lookup('v1', L1)).toBe(20);
    expect(lookup('v1', L2)).toBeUndefined();
    expect(lookup('v2', L1)).toBeUndefined();
  });
});
