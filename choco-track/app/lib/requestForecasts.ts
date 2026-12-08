import type { ForecastMap } from '../domain/forecast';
import type { InventoryResponse } from './handleInventory';

export interface ForecastRequest {
  readonly forecasts: ForecastMap;
  /** A message for the person when the forecast is missing or incomplete. */
  readonly note?: string;
}

type Post = (body: Record<string, unknown>) => Promise<InventoryResponse>;

/** Asks the server to read recent sales and forecast the restock day. Never throws: a failure leaves the plain plan, with a note. */
export const requestForecasts = async (post: Post): Promise<ForecastRequest> => {
  const result = await post({ intent: 'loadForecasts' });
  if (!result.ok) {
    return { forecasts: {}, note: `Predictive Inventory could not be used, so transfers use the plain minimums and maximums. ${result.message}` };
  }
  return { forecasts: result.forecasts ?? {}, ...(result.forecastNote ? { note: result.forecastNote } : {}) };
};
