import { buildForecasts, type ForecastMap } from '../domain/forecast';
import type { PredictiveSettings } from '../domain/predictive';
import type { TrackedVariant } from '../domain/tracking';
import type { GraphqlClient } from './client';
import { loadSales } from './salesHistory';

export interface ForecastResult {
  readonly forecasts: ForecastMap;
  /** Shown to the store team when Predictive Inventory is on but sales could not be used in full. */
  readonly note?: string;
}

const NOT_USED = 'Predictive Inventory is on, but sales history could not be read, so transfers use the plain maximums.';
const MAY_BE_SHORT = 'Predictive Inventory read the most recent orders only, so expected sales may be lower than they really are.';

/**
 * Forecasts for the locations where Predictive Inventory is on. Reads nothing when it is off everywhere. A failure to read
 * sales never blocks transfers: they fall back to the plain maximums and the note says so.
 */
export const loadForecasts = async (
  client: GraphqlClient,
  variants: readonly TrackedVariant[],
  settings: PredictiveSettings,
  now: Date,
): Promise<ForecastResult> => {
  if (settings.enabledLocationIds.length === 0 || variants.length === 0) return { forecasts: {} };
  const result = await loadSales(client, { now, weeks: settings.lookbackWeeks });
  if (!result.ok) return { forecasts: {}, note: `${NOT_USED} ${result.message}` };
  return { forecasts: buildForecasts({ variants, sales: result.sales, settings, now }), ...(result.truncated ? { note: MAY_BE_SHORT } : {}) };
};
