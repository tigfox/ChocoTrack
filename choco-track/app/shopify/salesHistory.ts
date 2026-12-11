import type { SalesMap } from '../domain/forecast';
import { logError } from '../lib/logError';
import type { GraphqlClient } from './client';
import { friendlyMessage, isThrottled, ShopifyApiError } from './errors';

/**
 * The read follows Shopify's pages until the lookback window is covered. Two safety valves only stop a read that is not ending
 * (a cursor that never runs out, or a store so large the answer would take minutes); they say so rather than hiding it.
 */
const ORDERS_PER_PAGE = 100;
const MAX_PAGES = 200;
const DEADLINE_MS = 90_000;
/** What the safety valves allow, for the notes that explain a stopped read. */
export const READ_LIMITS = { maxOrders: ORDERS_PER_PAGE * MAX_PAGES, seconds: DEADLINE_MS / 1000 } as const;
/** Waits before each retry when Shopify throttles (its GraphQL cost bucket is empty); after the last one the read gives up. */
const RETRY_WAITS_MS = [2000, 4000, 8000, 16_000, 30_000];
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
 * Units sold per variant and location (newest orders first, so a read that stops early keeps the most recent). A sale counts when a successful fulfillment ships it, at the location it shipped from.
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

/** Why a read stopped before the end of the window: its time limit, its page ceiling, or Shopify's throttling that did not clear. */
export type StopReason = 'time' | 'pages' | 'throttled';

export type SalesResult =
  | {
      readonly ok: true;
      readonly sales: SalesMap;
      /** The read stopped early, so counts may be short. */
      readonly truncated: boolean;
      readonly stopped?: StopReason;
      /** When truncated: the creation time of the oldest order read, so averages can use the time actually covered. */
      readonly coveredSince?: string;
      /** Milliseconds spent waiting because Shopify throttled the read. Absent when it did not. */
      readonly slowedMs?: number;
    }
  | { readonly ok: false; readonly message: string };

export interface SalesWindow {
  readonly now: Date;
  readonly weeks: number;
}

/** Replaceable in tests. */
export interface ReadClock {
  readonly sleep?: (ms: number) => Promise<void>;
  readonly clock?: () => number;
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type PageRead = { readonly kind: 'page'; readonly data: OrdersPage; readonly waitedMs: number } | { readonly kind: 'throttled'; readonly waitedMs: number };

/** One page, waiting and trying again while Shopify throttles. Other errors are thrown. */
const readPage = async (client: GraphqlClient, variables: Record<string, unknown>, sleep: (ms: number) => Promise<void>, attempt = 0, waitedMs = 0): Promise<PageRead> => {
  try {
    return { kind: 'page', data: await client<OrdersPage>(SALES_QUERY, variables), waitedMs };
  } catch (err) {
    if (!isThrottled(err)) throw err;
    const wait = RETRY_WAITS_MS[attempt];
    if (wait === undefined) return { kind: 'throttled', waitedMs };
    await sleep(wait);
    return readPage(client, variables, sleep, attempt + 1, waitedMs + wait);
  }
};

interface Progress {
  readonly orders: readonly OrderNode[];
  readonly slowedMs: number;
  readonly stopped?: StopReason;
}

/**
 * Reads the orders of the lookback window and totals them. Never throws: a failure leaves transfers on the plain maximums.
 * A read that Shopify throttles waits and carries on; one that has to stop early keeps what it read and says why.
 */
export const loadSales = async (client: GraphqlClient, { now, weeks }: SalesWindow, { sleep = realSleep, clock = Date.now }: ReadClock = {}): Promise<SalesResult> => {
  const since = new Date(now.getTime() - weeks * WEEK_MS).toISOString();
  // Only orders that have shipped something can add to a sale (fully or partly); unfulfilled ones are most of a busy store's open orders.
  const query = `created_at:>=${since} AND ${SHIPPED_FILTER}`;
  const startedAt = clock();
  try {
    const readFrom = async (after: string | null, page: number, so: Progress): Promise<Progress> => {
      const read = await readPage(client, { query, after }, sleep);
      const slowedMs = so.slowedMs + read.waitedMs;
      if (read.kind === 'throttled') {
        if (page === 1) throw new ShopifyApiError('Throttled', [{ extensions: { code: 'THROTTLED' } }]);
        return { orders: so.orders, slowedMs, stopped: 'throttled' };
      }
      const orders = [...so.orders, ...read.data.orders.nodes];
      const { hasNextPage, endCursor } = read.data.orders.pageInfo;
      if (!hasNextPage) return { orders, slowedMs };
      if (page >= MAX_PAGES) return { orders, slowedMs, stopped: 'pages' };
      if (clock() - startedAt > DEADLINE_MS) return { orders, slowedMs, stopped: 'time' };
      return readFrom(endCursor, page + 1, { orders, slowedMs });
    };
    const { orders, slowedMs, stopped } = await readFrom(null, 1, { orders: [], slowedMs: 0 });
    const coveredSince = stopped ? oldestCreatedAt(orders) : undefined;
    return {
      ok: true,
      sales: tallySales(orders),
      truncated: stopped !== undefined,
      ...(stopped ? { stopped } : {}),
      ...(coveredSince ? { coveredSince } : {}),
      ...(slowedMs > 0 ? { slowedMs } : {}),
    };
  } catch (err) {
    logError('sales history could not be read', err);
    return { ok: false, message: err instanceof ShopifyApiError ? friendlyMessage(err) : 'Sales history could not be read.' };
  }
};
