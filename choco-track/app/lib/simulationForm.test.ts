import { DEFAULT_SIMULATION } from '../domain/simulation';
import { rateLabel, rateOptionValue, ratesFor, simulationChanged, USE_DEFAULT, withRate } from './simulationForm';

describe('simulationForm', () => {
  it('sets a product rate without changing the original, and clears it for the default or bad input', () => {
    const rates = { a: 15 } as const;
    expect(withRate(rates, 'b', '90')).toEqual({ a: 15, b: 90 });
    expect(withRate(rates, 'a', '50')).toEqual({ a: 50 });
    expect(withRate(rates, 'a', USE_DEFAULT)).toEqual({});
    expect(withRate(rates, 'a', 'abc')).toEqual({});
    expect(withRate(rates, 'a', '150')).toEqual({});
    expect(withRate(rates, 'a', '7.5')).toEqual({});
    expect(withRate(rates, 'a', '0')).toEqual({ a: 0 });
    expect(rates).toEqual({ a: 15 });
  });
  it('maps a rate to a select value', () => {
    expect(rateOptionValue(undefined)).toBe('');
    expect(rateOptionValue(0)).toBe('0');
    expect(rateOptionValue(90)).toBe('90');
  });
  it('keeps rates only for the products shown', () => {
    expect(ratesFor({ a: 15, gone: 50 }, ['a', 'b'])).toEqual({ a: 15 });
  });
  it('sees a change in the switch, the default or any product', () => {
    const base = { ...DEFAULT_SIMULATION, rates: { a: 50 } };
    expect(simulationChanged(base, { ...base, rates: { a: 50 } })).toBe(false);
    expect(simulationChanged(base, { ...base, enabled: true })).toBe(true);
    expect(simulationChanged(base, { ...base, defaultRate: 50 })).toBe(true);
    expect(simulationChanged(base, { ...base, rates: { a: 90 } })).toBe(true);
    expect(simulationChanged(base, { ...base, rates: {} })).toBe(true);
  });
  it('labels rates plainly', () => {
    expect(rateLabel(0)).toBe('0% (no sales)');
    expect(rateLabel(50)).toBe('50% of the maximum a week');
  });
});
