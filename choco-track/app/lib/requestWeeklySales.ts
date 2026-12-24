import type { WeeklySalesByLocation, WeeklySalesMap } from '../domain/weeklySales';
import type { InventoryResponse } from './handleInventory';

export interface WeeklySalesRequest {
  readonly weekly: WeeklySalesMap;
  /** The same averages per location. Absent from a server that does not send them: the page then shows only the Total figure. */
  readonly byLocation?: WeeklySalesByLocation;
  /** A message for the person when the numbers are simulated, may be short, or are missing. */
  readonly note?: string;
  /** True when the numbers could not be had at all (a warning, not just information). */
  readonly failed?: true;
}

type Post = (body: Record<string, unknown>) => Promise<InventoryResponse>;

/** Asks the server to read recent sales and average them per week. Never throws: a failure comes back as a note. */
export const requestWeeklySales = async (post: Post): Promise<WeeklySalesRequest> => {
  try {
    const result = await post({ intent: 'loadWeeklySales' });
    if (!result.ok) return { weekly: {}, failed: true, note: `Weekly sales could not be read. ${result.message}` };
    return { weekly: result.weeklySales ?? {}, ...(result.weeklySalesByLocation ? { byLocation: result.weeklySalesByLocation } : {}), ...(result.weeklySalesNote ? { note: result.weeklySalesNote } : {}), ...(result.weeklySalesFailed ? { failed: true as const } : {}) };
  } catch {
    return { weekly: {}, failed: true, note: 'Weekly sales could not be read. Check your connection and try again.' };
  }
};
