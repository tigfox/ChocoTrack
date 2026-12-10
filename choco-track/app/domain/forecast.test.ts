import { buildForecasts, coveredWeeks, daysUntil, expectedFrom, forecastFor, historyWeeks } from './forecast';
import { DEFAULT_PREDICTIVE, type PredictiveSettings } from './predictive';
import type { TrackedVariant } from './tracking';

const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';
const NOW = new Date('2026-11-29T12:00:00Z'); // a Sunday
const S: PredictiveSettings = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1] };
const FRIDAY = 5;

describe('daysUntil', () => {
  const at = (iso: string, weekday: number, tz = 'UTC') => daysUntil(new Date(iso), weekday, tz);
  it('counts the days to the next occurrence of the weekday', () => {
    expect(at('2026-11-29T12:00:00Z', FRIDAY)).toBe(5); // Sunday
    expect(at('2026-11-30T12:00:00Z', FRIDAY)).toBe(4); // Monday
    expect(at('2026-12-01T12:00:00Z', FRIDAY)).toBe(3); // Tuesday
    expect(at('2026-12-03T12:00:00Z', FRIDAY)).toBe(1); // Thursday
    expect(at('2026-12-05T12:00:00Z', FRIDAY)).toBe(6); // Saturday
  });
  it('plans for next week on the restock day itself', () => {
    expect(at('2026-12-04T09:00:00Z', FRIDAY)).toBe(7);
  });
  it('works for any weekday, across a month and a year end', () => {
    expect(at('2026-12-30T12:00:00Z', 1)).toBe(5); // Wednesday to Monday, into January
    expect(at('2026-11-29T12:00:00Z', 0)).toBe(7); // Sunday to Sunday
  });
  it('uses the store day, not the server day, around midnight', () => {
    // 02:00 UTC on Saturday 5 Dec is 21:00 on Friday 4 Dec in New York
    expect(at('2026-12-05T02:00:00Z', FRIDAY, 'UTC')).toBe(6);
    expect(at('2026-12-05T02:00:00Z', FRIDAY, 'America/New_York')).toBe(7);
    // 23:00 UTC on Thursday 3 Dec is already Friday 4 Dec in Sydney
    expect(at('2026-12-03T23:00:00Z', FRIDAY, 'Australia/Sydney')).toBe(7);
    expect(at('2026-12-03T23:00:00Z', FRIDAY, 'UTC')).toBe(1);
  });
  it('falls back to UTC for an unknown time zone', () => {
    expect(at('2026-12-01T12:00:00Z', FRIDAY, 'Not/AZone')).toBe(3);
  });
});

describe('historyWeeks', () => {
  it('is the lookback when the age is unknown or long enough', () => {
    expect(historyWeeks(undefined, NOW, 4)).toBe(4);
    expect(historyWeeks('2026-01-01T00:00:00Z', NOW, 4)).toBe(4);
  });
  it('is the exact weeks the item has existed when that is shorter, not rounded down', () => {
    expect(historyWeeks('2026-11-12T12:00:00Z', NOW, 4)).toBeCloseTo(17 / 7, 10);
    expect(historyWeeks('2026-11-28T12:00:00Z', NOW, 4)).toBeCloseTo(1 / 7, 10);
    expect(historyWeeks('2026-11-29T12:00:00Z', NOW, 4)).toBe(0);
  });
  it('treats a future or unreadable date as no history', () => {
    expect(historyWeeks('2027-01-01T00:00:00Z', NOW, 4)).toBe(0);
    expect(historyWeeks('garbage', NOW, 4)).toBe(0);
  });
});

describe('coveredWeeks', () => {
  it('is the weeks from the oldest order read to now', () => {
    expect(coveredWeeks('2026-11-15T12:00:00Z', NOW)).toBe(2);
  });
  it('is undefined when the read was complete or the date is unusable', () => {
    expect(coveredWeeks(undefined, NOW)).toBeUndefined();
    expect(coveredWeeks('garbage', NOW)).toBeUndefined();
  });
  it('is zero for a date in the future', () => {
    expect(coveredWeeks('2027-01-01T00:00:00Z', NOW)).toBe(0);
  });
});

describe('forecastFor', () => {
  it('spreads the weekly average evenly over the days to the deadline', () => {
    // 40 units over 4 weeks = 10 a week; 3 days of 10/7 = 4.28 -> 5
    expect(forecastFor({ units: 40, weeks: 4, days: 3, settings: S })).toEqual({ weeklyAvg: 10, expected: 5, days: 3 });
    expect(forecastFor({ units: 40, weeks: 4, days: 7, settings: S })).toEqual({ weeklyAvg: 10, expected: 10, days: 7 });
  });
  it('expects nothing when nothing sold', () => {
    expect(forecastFor({ units: 0, weeks: 4, days: 5, settings: S })).toEqual({ weeklyAvg: 0, expected: 0, days: 5 });
  });
  it('applies the safety factor', () => {
    expect(forecastFor({ units: 28, weeks: 4, days: 7, settings: { ...S, safetyFactor: 1.5 } })?.expected).toBe(11); // 7 * 1.5 = 10.5
  });
  it('does not round up for floating point noise', () => {
    expect(forecastFor({ units: 21, weeks: 3, days: 3, settings: { ...S, lookbackWeeks: 3, minHistoryWeeks: 1 } })?.expected).toBe(3); // 7 a week, 3 days = 3
  });
  it('gives nothing with too little history', () => {
    expect(forecastFor({ units: 40, weeks: 1, days: 3, settings: S })).toBeUndefined();
    expect(forecastFor({ units: 40, weeks: 0, days: 3, settings: S })).toBeUndefined();
  });
});

const variant = (id: string, over: Partial<TrackedVariant> = {}): TrackedVariant => ({
  id, productId: 'p', productTitle: 'P', title: 'V', sku: '', targets: { [L1]: { min: 2, max: 12 }, [L2]: { min: 2, max: 12 } }, ...over,
});
const base = { settings: S, now: NOW, days: 5 };

describe('buildForecasts', () => {
  const sales = { v1: { [L1]: 40, [L2]: 40 } };
  it('forecasts only enabled locations that have a target', () => {
    expect(buildForecasts({ ...base, variants: [variant('v1')], sales })).toEqual({ v1: { [L1]: { weeklyAvg: 10, expected: 8, days: 5 } } }); // 10/7*5 = 7.14
  });
  it('averages over the weeks a cut-off read actually covered, not the full lookback', () => {
    // 40 units in the 2 weeks that were read = 20 a week (not 10 over four)
    const f = buildForecasts({ ...base, variants: [variant('v1')], sales: { v1: { [L1]: 40 } }, coveredWeeks: 2 });
    expect(f.v1?.[L1]?.weeklyAvg).toBe(20);
  });
  it('gives no forecast when the cut-off read covered less than the minimum history', () => {
    expect(buildForecasts({ ...base, variants: [variant('v1')], sales: { v1: { [L1]: 40 } }, coveredWeeks: 1 })).toEqual({});
  });
  it('skips untracked variants and variants without a target at the location', () => {
    const f = buildForecasts({
      ...base,
      variants: [variant('v1', { untracked: true }), variant('v2', { targets: { [L2]: { min: 1, max: 2 } } })],
      sales: { v1: { [L1]: 40 }, v2: { [L1]: 40 } },
    });
    expect(f).toEqual({});
  });
  it('treats no recorded sales as zero sales', () => {
    expect(buildForecasts({ ...base, variants: [variant('v9')], sales: {} })).toEqual({ v9: { [L1]: { weeklyAvg: 0, expected: 0, days: 5 } } });
  });
  it('uses the item age to shorten the window and to withhold a forecast', () => {
    const young = variant('v1', { createdAt: '2026-11-12T12:00:00Z' }); // 17 days: 40 units over 17/7 weeks, not over 2
    const f = buildForecasts({ ...base, variants: [young], sales }).v1?.[L1];
    expect(f?.weeklyAvg).toBeCloseTo(40 / (17 / 7), 10);
    expect(f?.expected).toBe(12); // 16.47 a week for 5 days
    const newborn = variant('v1', { createdAt: '2026-11-25T12:00:00Z' });
    expect(buildForecasts({ ...base, variants: [newborn], sales })).toEqual({});
  });
  it('gives nothing when no location is enabled', () => {
    expect(buildForecasts({ ...base, variants: [variant('v1')], sales, settings: DEFAULT_PREDICTIVE })).toEqual({});
  });
});

describe('expectedFrom', () => {
  it('looks up the expected sales by variant and location', () => {
    const lookup = expectedFrom({ v1: { [L1]: { weeklyAvg: 10, expected: 8, days: 5 } } });
    expect(lookup('v1', L1)).toBe(8);
    expect(lookup('v1', L2)).toBeUndefined();
    expect(lookup('v2', L1)).toBeUndefined();
  });
});
