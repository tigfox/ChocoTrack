export interface UserError {
  readonly field?: readonly string[] | null;
  readonly message: string;
  readonly code?: string | null;
}

/** The request itself failed (network, auth, throttling, malformed query). */
export class ShopifyApiError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = 'ShopifyApiError';
  }
}

/** Shopify accepted the request but rejected the change (a `userErrors` response). */
export class ShopifyUserErrors extends Error {
  constructor(readonly label: string, readonly errors: readonly UserError[]) {
    super(`${label}: ${errors.map((e) => e.message).join('; ')}`);
    this.name = 'ShopifyUserErrors';
  }
  get isStale(): boolean {
    return this.errors.some((e) => e.code === 'CHANGE_FROM_QUANTITY_STALE');
  }
  /** A metafield was edited by someone else since it was read (a compareDigest mismatch). */
  get isStaleObject(): boolean {
    return this.errors.some((e) => e.code === 'STALE_OBJECT');
  }
}

export const assertNoUserErrors = (label: string, errors: readonly UserError[] | null | undefined): void => {
  if (errors && errors.length > 0) throw new ShopifyUserErrors(label, errors);
};

export const STALE_STOCK_MESSAGE =
  "Stock changed while you were reviewing (for example, another sale). We've refreshed the quantities - please check and submit again.";

export const STALE_TARGETS_MESSAGE = 'Someone else changed these targets. Reload the page to see the latest, then try again.';

export const MISSING_PERMISSION_MESSAGE =
  'The app needs a permission it has not been granted yet. Reopen the app from Shopify and approve the update, then try again.';

/** Shopify is rate limiting: its GraphQL bucket is empty, so the same call works again after a short wait. */
export const isThrottled = (err: unknown): boolean => {
  if (!(err instanceof ShopifyApiError)) return false;
  if (/throttled|too many requests/i.test(err.message)) return true;
  return Array.isArray(err.details) && err.details.some((d) => (d as { extensions?: { code?: string } } | null)?.extensions?.code === 'THROTTLED');
};

export const THROTTLED_MESSAGE = "Shopify is limiting how fast the app can read right now (the store is busy). Please try again in a minute.";

const isPermissionError = (message: string): boolean => /access denied|access scope/i.test(message);

/** A message safe to show in the admin UI. */
export const friendlyMessage = (err: unknown): string => {
  if (err instanceof ShopifyUserErrors) {
    if (err.isStale) return STALE_STOCK_MESSAGE;
    return err.isStaleObject ? STALE_TARGETS_MESSAGE : err.errors.map((e) => e.message).join(' ');
  }
  if (isThrottled(err)) return THROTTLED_MESSAGE;
  if (err instanceof ShopifyApiError && isPermissionError(err.message)) return MISSING_PERMISSION_MESSAGE;
  if (err instanceof ShopifyApiError) return 'Shopify could not be reached or rejected the request. Please try again.';
  return 'Something went wrong. Please try again.';
};
