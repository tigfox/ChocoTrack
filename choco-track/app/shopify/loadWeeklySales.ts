import type { PredictiveSettings } from '../domain/predictive';
import { simulatedSales, withoutAge, type SimulationSettings } from '../domain/simulation';
import type { TrackedVariant } from '../domain/tracking';
import { coveredWeeks } from '../domain/forecast';
import { weeklySalesByVariant, type WeeklySalesMap } from '../domain/weeklySales';
import type { GraphqlClient } from './client';
import { loadSales } from './salesHistory';

export interface WeeklySalesResult {
  readonly weekly: WeeklySalesMap;
  /** Shown to the store team when the numbers are simulated, may be short, or could not be read. */
  readonly note?: string;
  /** True when orders could not be read at all. */
  readonly failed?: true;
}

const SIMULATING = 'Simulated sales are on (dev app only): these numbers come from the rates set on the Settings page, not from real orders.';
const COULD_NOT_READ = 'Weekly sales could not be read.';
const MAY_BE_SHORT = 'Only the most recent orders were read (the read stops at 1,000), so the weekly sales may be lower than they really are.';
const coveredNote = (weeks: number): string =>
  `Only the most recent orders were read (the read stops at 1,000), covering the last ${Math.max(1, Math.round(weeks * 7))} days, so the averages use just those days.`;

/**
 * Average units sold a week for each tracked variant, over all locations. Works whether or not Predictive Inventory is on: only
 * its lookback and minimum history are used. A failure never throws; it comes back as a note with no numbers.
 */
export const loadWeeklySales = async (
  client: GraphqlClient,
  variants: readonly TrackedVariant[],
  settings: PredictiveSettings,
  now: Date,
  /** Passed only where simulation is available. When it is enabled, it replaces the sales read and writes nothing. */
  simulation?: SimulationSettings,
): Promise<WeeklySalesResult> => {
  if (variants.length === 0) return { weekly: {} };
  if (simulation?.enabled === true) {
    const sales = simulatedSales({ variants, settings: simulation, weeks: settings.lookbackWeeks });
    return { weekly: weeklySalesByVariant({ variants: withoutAge(variants), sales, settings, now }), note: SIMULATING };
  }
  const result = await loadSales(client, { now, weeks: settings.lookbackWeeks });
  if (!result.ok) return { weekly: {}, failed: true, note: `${COULD_NOT_READ} ${result.message}` };
  const covered = coveredWeeks(result.coveredSince, now);
  return {
    weekly: weeklySalesByVariant({ variants, sales: result.sales, settings, now, ...(covered !== undefined ? { coveredWeeks: covered } : {}) }),
    ...(result.truncated ? { note: covered !== undefined ? coveredNote(covered) : MAY_BE_SHORT } : {}),
  };
};
