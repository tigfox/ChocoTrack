import type { SalesMap } from '../domain/forecast';
import { logError } from '../lib/logError';
import type { GraphqlClient } from './client';
import { friendlyMessage, ShopifyApiError } from './errors';

/** Orders per page and pages per read: at most 1,000 orders, which a small store does not reach in 8 weeks. */
const ORDERS_PER_PAGE = 25;
const MAX_PAGES = 40;
const LINES_PER_ORDER = 50;
const SHIPPED_FILTER = '(fulfillment_status:shipped OR fulfillment_status:partial)';
const WEEK_MS = 7 * 86_400_000;

const SALES_QUERY = `#graphql
  query SalesHistory($query: String!, $after: String) {
    orders(first: ${ORDERS_PER_PAGE}, after: $after, query: $query, sortKey: CREATED_AT, reverse: true) {
      nodes {
        createdAt
        cancelledAt
        fulfillments {
          status
          location { id }
          fulfillmentLineItems(first: ${LINES_PER_ORDER}) { nodes { quantity lineItem { variant { id } } } }
        }
        refunds {
          refundLineItems(first: ${LINES_PER_ORDER}) { nodes { quantity restockType location { id } lineItem { variant { id } } } }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

interface VariantRef {
  readonly variant: { readonly id: string } | null;
}

export interface OrderNode {
  /** When the order was created; used to say how far back a cut-off read got. */
  readonly createdAt?: string;
  readonly cancelledAt: string | null;
  readonly fulfillments: ReadonlyArray<{
    readonly status: string;
    readonly location: { readonly id: string } | null;
    readonly fulfillmentLineItems: { readonly nodes: ReadonlyArray<{ readonly quantity: number; readonly lineItem: VariantRef }> };
  }>;
  readonly refunds: ReadonlyArray<{
    readonly refundLineItems: {
      readonly nodes: ReadonlyArray<{
        readonly quantity: number;
        readonly restockType: string;
        readonly location: { readonly id: string } | null;
        readonly lineItem: VariantRef;
      }>;
    };
  }>;
}

interface OrdersPage {
  readonly orders: { readonly nodes: readonly OrderNode[]; readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null } };
}

interface Entry {
  readonly variantId: string;
  readonly locationId: string;
  readonly units: number;
}

const add = (sales: SalesMap, { variantId, locationId, units }: Entry): SalesMap => ({
  ...sales,
  [variantId]: { ...sales[variantId], [locationId]: (sales[variantId]?.[locationId] ?? 0) + units },
});

const shipped = (order: OrderNode): readonly Entry[] =>
  order.cancelledAt !== null
    ? []
    : order.fulfillments
        .filter((f) => f.status === 'SUCCESS' && f.location !== null)
        .flatMap((f) =>
          f.fulfillmentLineItems.nodes.flatMap((l) => (l.lineItem.variant ? [{ variantId: l.lineItem.variant.id, locationId: f.location?.id ?? '', units: l.quantity }] : [])),
        );

/** Restock types that are returns of goods that shipped. CANCEL is an item cancelled before it shipped and NO_RESTOCK put nothing back. */
const RETURNED = new Set(['RETURN', 'LEGACY_RESTOCK']);

/** Stock that came back: a return puts units on a shelf again. */
const returned = (order: OrderNode): readonly Entry[] =>
  order.refunds.flatMap((r) =>
    r.refundLineItems.nodes.flatMap((l) =>
      RETURNED.has(l.restockType) && l.location !== null && l.lineItem.variant
        ? [{ variantId: l.lineItem.variant.id, locationId: l.location.id, units: -l.quantity }]
        : [],
    ),
  );

/**
 * Units sold per variant and location (newest orders first, so a read that stops at the page limit keeps the most recent). A sale counts when a successful fulfillment ships it, at the location it shipped from.
 * Cancelled orders are skipped; returns of shipped goods are subtracted where they were restocked, never taking a count below zero.
 * A return where nothing was sold is ignored.
 */
export const tallySales = (orders: readonly OrderNode[]): SalesMap => {
  const sold = orders.flatMap(shipped).reduce<SalesMap>(add, {});
  const net = orders.flatMap(returned).reduce<SalesMap>((acc, e) => {
    const have = acc[e.variantId]?.[e.locationId];
    return have === undefined ? acc : add(acc, { ...e, units: Math.max(e.units, -have) });
  }, sold);
  return net;
};

/** The earliest creation time among the orders, or undefined when none carries a usable one. */
const oldestCreatedAt = (orders: readonly OrderNode[]): string | undefined => {
  const times = orders.flatMap((o) => (o.createdAt && !Number.isNaN(Date.parse(o.createdAt)) ? [Date.parse(o.createdAt)] : []));
  return times.length === 0 ? undefined : new Date(Math.min(...times)).toISOString();
};

export type SalesResult =
  | {
      readonly ok: true;
      readonly sales: SalesMap;
      /** The page limit was reached, so counts may be short. */
      readonly truncated: boolean;
      /** When truncated: the creation time of the oldest order read, so averages can use the time actually covered. */
      readonly coveredSince?: string;
    }
  | { readonly ok: false; readonly message: string };

export interface SalesWindow {
  readonly now: Date;
  readonly weeks: number;
}

/** Reads the orders of the lookback window and totals them. Never throws: a failure leaves transfers on the plain maximums. */
export const loadSales = async (client: GraphqlClient, { now, weeks }: SalesWindow): Promise<SalesResult> => {
  const since = new Date(now.getTime() - weeks * WEEK_MS).toISOString();
  // Only orders that have shipped something can add to a sale (fully or partly); unfulfilled ones are most of a busy store's open orders.
  const query = `created_at:>=${since} AND ${SHIPPED_FILTER}`;
  try {
    const readPage = async (after: string | null, page: number, found: readonly OrderNode[]): Promise<{ orders: readonly OrderNode[]; truncated: boolean }> => {
      const data = await client<OrdersPage>(SALES_QUERY, { query, after });
      const orders = [...found, ...data.orders.nodes];
      const { hasNextPage, endCursor } = data.orders.pageInfo;
      if (!hasNextPage) return { orders, truncated: false };
      return page < MAX_PAGES ? readPage(endCursor, page + 1, orders) : { orders, truncated: true };
    };
    const { orders, truncated } = await readPage(null, 1, []);
    const coveredSince = truncated ? oldestCreatedAt(orders) : undefined;
    return { ok: true, sales: tallySales(orders), truncated, ...(coveredSince ? { coveredSince } : {}) };
  } catch (err) {
    logError('sales history could not be read', err);
    return { ok: false, message: err instanceof ShopifyApiError ? friendlyMessage(err) : 'Sales history could not be read.' };
  }
};
