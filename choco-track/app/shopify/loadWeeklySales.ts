import type { PredictiveSettings } from '../domain/predictive';
import { simulatedSales, withoutAge, type SimulationSettings } from '../domain/simulation';
import type { TrackedVariant } from '../domain/tracking';
import { coveredWeeks } from '../domain/forecast';
import { weeklySalesByLocation, weeklySalesByVariant, type WeeklySalesByLocation, type WeeklySalesInput, type WeeklySalesMap } from '../domain/weeklySales';
import type { GraphqlClient } from './client';
import { loadSales, type ReadClock } from './salesHistory';
import { salesReadNote } from './salesReadNote';

export interface WeeklySalesResult {
  readonly weekly: WeeklySalesMap;
  /** The same averages one location at a time (see `locationWeekly` for reading a cell). */
  readonly byLocation: WeeklySalesByLocation;
  /** Shown to the store team when the numbers are simulated, may be short, or could not be read. */
  readonly note?: string;
  /** True when orders could not be read at all. */
  readonly failed?: true;
}

const SIMULATING = 'Simulated sales are on (dev app only): these numbers come from the rates set on the Settings page, not from real orders.';
const COULD_NOT_READ = 'Weekly sales could not be read.';

const averages = (input: WeeklySalesInput): Pick<WeeklySalesResult, 'weekly' | 'byLocation'> => ({
  weekly: weeklySalesByVariant(input),
  byLocation: weeklySalesByLocation(input),
});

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
  /** Replaces the waiting and the clock in tests. */
  readClock?: ReadClock,
): Promise<WeeklySalesResult> => {
  if (variants.length === 0) return { weekly: {}, byLocation: {} };
  if (simulation?.enabled === true) {
    const sales = simulatedSales({ variants, settings: simulation, weeks: settings.lookbackWeeks });
    return { ...averages({ variants: withoutAge(variants), sales, settings, now }), note: SIMULATING };
  }
  const result = await loadSales(client, { now, weeks: settings.lookbackWeeks }, readClock);
  if (!result.ok) return { weekly: {}, byLocation: {}, failed: true, note: `${COULD_NOT_READ} ${result.message}` };
  const covered = coveredWeeks(result.coveredSince, now);
  const note = salesReadNote(result, 'Weekly sales', covered === undefined ? undefined : covered * 7);
  return {
    ...averages({ variants, sales: result.sales, settings, now, ...(covered !== undefined ? { coveredWeeks: covered } : {}) }),
    ...(note ? { note } : {}),
  };
};
