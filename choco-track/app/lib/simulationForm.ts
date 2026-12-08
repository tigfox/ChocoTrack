import { RATE_CHOICES, type SimulationSettings } from '../domain/simulation';

/** The value of a rate select: a percentage, or empty for "use the default". */
export const USE_DEFAULT = '';

export const rateOptionValue = (rate: number | undefined): string => (rate === undefined ? USE_DEFAULT : String(rate));

/** A copy of the rates with one product's rate set, or cleared (back to the default) when the choice is empty or unreadable. */
export const withRate = (rates: Readonly<Record<string, number>>, productId: string, choice: string): Readonly<Record<string, number>> => {
  const rest = Object.fromEntries(Object.entries(rates).filter(([id]) => id !== productId));
  const rate = Number(choice);
  return choice === USE_DEFAULT || !Number.isInteger(rate) || rate < 0 || rate > 100 ? rest : { ...rest, [productId]: rate };
};

/** Rates for products that are no longer tracked are left out, so the saved list stays as short as the screen. */
export const ratesFor = (rates: Readonly<Record<string, number>>, productIds: readonly string[]): Readonly<Record<string, number>> =>
  Object.fromEntries(Object.entries(rates).filter(([id]) => productIds.includes(id)));

export const simulationChanged = (a: SimulationSettings, b: SimulationSettings): boolean => {
  const keys = new Set([...Object.keys(a.rates), ...Object.keys(b.rates)]);
  return a.enabled !== b.enabled || a.defaultRate !== b.defaultRate || [...keys].some((k) => a.rates[k] !== b.rates[k]);
};

/** The labels the rate selects show. */
export const rateLabel = (rate: number): string => (rate === 0 ? '0% (no sales)' : `${rate}% of the maximum a week`);

export const RATE_VALUES: readonly number[] = RATE_CHOICES;
