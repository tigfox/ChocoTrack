import { buildForecasts, coveredWeeks, daysUntil, type ForecastMap } from '../domain/forecast';
import type { PredictiveSettings } from '../domain/predictive';
import { simulatedSales, withoutAge, type SimulationSettings } from '../domain/simulation';
import type { TrackedVariant } from '../domain/tracking';
import type { GraphqlClient } from './client';
import { loadSales } from './salesHistory';
import { loadTimeZone } from './shopTimeZone';

export interface ForecastResult {
  readonly forecasts: ForecastMap;
  /** Shown to the store team when Predictive Inventory is on but sales could not be used in full. */
  readonly note?: string;
}

const SIMULATING = 'Simulated sales are on (dev app only): these quantities come from the rates set on the Settings page, not from real orders.';
const NOT_USED = 'Predictive Inventory is on, but sales history could not be read, so transfers use the plain minimums and maximums.';
const MAY_BE_SHORT = 'Predictive Inventory read only the most recent orders (the read stops at 1,000), so expected sales may be lower than they really are.';
const coveredNote = (weeks: number): string =>
  `Predictive Inventory read only the most recent orders (the read stops at 1,000), covering the last ${Math.max(1, Math.round(weeks * 7))} days, so expected sales use just those days.`;

/**
 * Forecasts for the locations where Predictive Inventory is on. Reads nothing when it is off everywhere. A failure to read
 * sales never blocks transfers: they fall back to the plain maximums and the note says so.
 */
export const loadForecasts = async (
  client: GraphqlClient,
  variants: readonly TrackedVariant[],
  settings: PredictiveSettings,
  now: Date,
  /** Passed only where simulation is available. When it is enabled, it replaces the sales read and writes nothing. */
  simulation?: SimulationSettings,
): Promise<ForecastResult> => {
  if (settings.enabledLocationIds.length === 0 || variants.length === 0) return { forecasts: {} };
  const simulating = simulation?.enabled === true;
  // The time zone and the orders are independent reads, so they go together.
  const [zone, result] = await Promise.all([
    loadTimeZone(client),
    simulating ? Promise.resolve(undefined) : loadSales(client, { now, weeks: settings.lookbackWeeks }),
  ]);
  const days = daysUntil(now, settings.restockDay, zone);
  if (simulation && simulating) {
    const sales = simulatedSales({ variants, settings: simulation, weeks: settings.lookbackWeeks });
    return { forecasts: buildForecasts({ variants: withoutAge(variants), sales, settings, now, days }), note: SIMULATING };
  }
  if (!result) return { forecasts: {} };
  if (!result.ok) return { forecasts: {}, note: `${NOT_USED} ${result.message}` };
  const covered = coveredWeeks(result.coveredSince, now);
  return {
    forecasts: buildForecasts({ variants, sales: result.sales, settings, now, days, ...(covered !== undefined ? { coveredWeeks: covered } : {}) }),
    ...(result.truncated ? { note: covered !== undefined ? coveredNote(covered) : MAY_BE_SHORT } : {}),
  };
};
