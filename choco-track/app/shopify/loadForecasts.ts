import { buildForecasts, coveredWeeks, daysUntil, type ForecastMap } from '../domain/forecast';
import type { PredictiveSettings } from '../domain/predictive';
import { simulatedSales, withoutAge, type SimulationSettings } from '../domain/simulation';
import type { TrackedVariant } from '../domain/tracking';
import type { GraphqlClient } from './client';
import { loadSales, type ReadClock } from './salesHistory';
import { salesReadNote } from './salesReadNote';
import { loadTimeZone } from './shopTimeZone';

export interface ForecastResult {
  readonly forecasts: ForecastMap;
  /** Shown to the store team when Predictive Inventory is on but sales could not be used in full. */
  readonly note?: string;
}

const SIMULATING = 'Simulated sales are on (dev app only): these quantities come from the rates set on the Settings page, not from real orders.';
const NOT_USED = 'Predictive Inventory is on, but sales history could not be read, so transfers use the plain minimums and maximums.';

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
  /** Replaces the waiting and the clock in tests. */
  readClock?: ReadClock,
): Promise<ForecastResult> => {
  if (settings.enabledLocationIds.length === 0 || variants.length === 0) return { forecasts: {} };
  const simulating = simulation?.enabled === true;
  // The time zone and the orders are independent reads, so they go together.
  const [zone, result] = await Promise.all([
    loadTimeZone(client),
    simulating ? Promise.resolve(undefined) : loadSales(client, { now, weeks: settings.lookbackWeeks }, readClock),
  ]);
  const days = daysUntil(now, settings.restockDay, zone);
  if (simulation && simulating) {
    const sales = simulatedSales({ variants, settings: simulation, weeks: settings.lookbackWeeks });
    return { forecasts: buildForecasts({ variants: withoutAge(variants), sales, settings, now, days }), note: SIMULATING };
  }
  if (!result) return { forecasts: {} };
  if (!result.ok) return { forecasts: {}, note: `${NOT_USED} ${result.message}` };
  const covered = coveredWeeks(result.coveredSince, now);
  const note = salesReadNote(result, 'Predictive Inventory', covered === undefined ? undefined : covered * 7);
  return {
    forecasts: buildForecasts({ variants, sales: result.sales, settings, now, days, ...(covered !== undefined ? { coveredWeeks: covered } : {}) }),
    ...(note ? { note } : {}),
  };
};
