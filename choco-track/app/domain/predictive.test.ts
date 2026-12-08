import { DEFAULT_PREDICTIVE, parsePredictive, serializePredictive, validatePredictive, type PredictiveSettings } from './predictive';

const L1 = 'gid://shopify/Location/1';

describe('validatePredictive', () => {
  it('accepts the defaults', () => expect(validatePredictive(DEFAULT_PREDICTIVE)).toBeUndefined());
  it.each<[string, Partial<PredictiveSettings>]>([
    ['lookback below 1', { lookbackWeeks: 0 }],
    ['lookback above 8', { lookbackWeeks: 9 }],
    ['fractional lookback', { lookbackWeeks: 2.5 }],
    ['restock day below 0', { restockDay: -1 }],
    ['restock day above 6', { restockDay: 7 }],
    ['fractional restock day', { restockDay: 4.5 }],
    ['safety below 0.5', { safetyFactor: 0.4 }],
    ['safety above 3', { safetyFactor: 3.1 }],
    ['safety not a number', { safetyFactor: Number.NaN }],
    ['min history below 1', { minHistoryWeeks: 0 }],
    ['min history above lookback', { lookbackWeeks: 3, minHistoryWeeks: 4 }],
  ])('rejects %s', (_name, change) => expect(validatePredictive({ ...DEFAULT_PREDICTIVE, ...change })).toEqual(expect.any(String)));
});

describe('parsePredictive', () => {
  it('falls back to the defaults for nothing, bad JSON or the wrong shape', () => {
    expect(parsePredictive(undefined)).toEqual(DEFAULT_PREDICTIVE);
    expect(parsePredictive('{nope')).toEqual(DEFAULT_PREDICTIVE);
    expect(parsePredictive('[1]')).toEqual(DEFAULT_PREDICTIVE);
    expect(parsePredictive('null')).toEqual(DEFAULT_PREDICTIVE);
  });
  it('round-trips saved settings', () => {
    const s: PredictiveSettings = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1], lookbackWeeks: 6, restockDay: 4, safetyFactor: 1.5 };
    expect(parsePredictive(serializePredictive(s))).toEqual(s);
  });
  it('replaces each invalid field with its default and drops bad location ids and repeats', () => {
    const raw = JSON.stringify({ enabledLocationIds: [L1, L1, 'x', 5], lookbackWeeks: 99, restockDay: 2, safetyFactor: 'a' });
    expect(parsePredictive(raw)).toEqual({ ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1], restockDay: 2 });
  });
  it('defaults the restock day to Friday and forgets the old cover and cap settings', () => {
    expect(DEFAULT_PREDICTIVE.restockDay).toBe(5);
    expect(parsePredictive(JSON.stringify({ coverWeeks: 3, capMultiple: 5 }))).toEqual(DEFAULT_PREDICTIVE);
    expect(parsePredictive(JSON.stringify({ coverWeeks: 3, capMultiple: 5 }))).not.toHaveProperty('coverWeeks');
  });
  it('keeps min history within the lookback', () => {
    expect(parsePredictive(JSON.stringify({ lookbackWeeks: 2, minHistoryWeeks: 5 }))).toMatchObject({ lookbackWeeks: 2, minHistoryWeeks: 2 });
  });
});
