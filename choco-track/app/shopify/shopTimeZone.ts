import { logError } from '../lib/logError';
import type { GraphqlClient } from './client';

const TIME_ZONE_QUERY = `#graphql
  query ShopTimeZone { shop { ianaTimezone } }
`;

/** The store's IANA time zone, so "today" and the restock day are the store's. Falls back to UTC if it cannot be read. */
export const loadTimeZone = async (client: GraphqlClient): Promise<string> => {
  try {
    const data = await client<{ shop: { ianaTimezone: string | null } }>(TIME_ZONE_QUERY);
    return data.shop.ianaTimezone || 'UTC';
  } catch (err) {
    logError('shop time zone could not be read', err);
    return 'UTC';
  }
};
