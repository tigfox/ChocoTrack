import type { LevelMap } from '../domain/tracking';
import type { ReportProduct } from '../shopify/trackedCatalog';
import type { InventoryResponse } from './handleInventory';

export type TrackedRead =
  | { readonly ok: true; readonly products: readonly ReportProduct[]; readonly levels: LevelMap }
  | { readonly ok: false; readonly message: string };

type Post = (body: Record<string, unknown>) => Promise<InventoryResponse>;

/** Asks the server for the tracked products and their stock. Never throws. */
export const requestTracked = async (post: Post): Promise<TrackedRead> => {
  const result = await post({ intent: 'loadTracked' });
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, products: result.tracked?.products ?? [], levels: result.tracked?.levels ?? {} };
};
