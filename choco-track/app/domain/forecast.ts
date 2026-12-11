import type { PredictiveSettings } from './predictive';
import type { TrackedVariant } from './tracking';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const DAYS_IN_WEEK = 7;
/** Guards against floating point noise (3 * 1.0000000001 must not round up to 4). */
const EPSILON = 1e-9;
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Units sold in the lookback window: variantId -> locationId -> units. */
export type SalesMap = Readonly<Record<string, Readonly<Record<string, number>>>>;

export interface Forecast {
  /** Average units sold a week at this location. */
  readonly weeklyAvg: number;
  /** Units expected to sell between now and the restock day. */
  readonly expected: number;
  /** The days from today to the restock day, which `expected` covers. */
  readonly days: number;
}

/** variantId -> locationId -> forecast. Present only where Predictive Inventory applies. */
export type ForecastMap = Readonly<Record<string, Readonly<Record<string, Forecast>>>>;

const localWeekday = (now: Date, timeZone: string): number => {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(now);
  return SHORT_WEEKDAYS.indexOf(name as (typeof SHORT_WEEKDAYS)[number]);
};

/**
 * Days from today to the next restock day (0 is Sunday, 5 is Friday), in the store's time zone. On the restock day itself it
 * is a whole week: a draft made today cannot arrive for today. An unknown time zone is read as UTC.
 */
export const daysUntil = (now: Date, weekday: number, timeZone: string): number => {
  let today: number;
  try {
    today = localWeekday(now, timeZone);
  } catch {
    today = localWeekday(now, 'UTC');
  }
  return ((weekday - today + DAYS_IN_WEEK) % DAYS_IN_WEEK) || DAYS_IN_WEEK;
};

/**
 * Weeks of history to average: the lookback, or the item's exact age in weeks when it has not existed that long (sales since it
 * was created are divided by the time it has existed, not by a rounded-down figure). An unknown creation date counts as a full
 * lookback; a future or unreadable one counts as no history.
 */
export const historyWeeks = (createdAt: string | undefined, now: Date, lookbackWeeks: number): number => {
  if (createdAt === undefined) return lookbackWeeks;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.min(lookbackWeeks, (now.getTime() - created) / WEEK_MS));
};

/**
 * Weeks of sales a cut-off orders read covered: from the oldest order it read to now. Undefined when the read was complete
 * (or the date is unusable), meaning the whole lookback was read.
 */
export const coveredWeeks = (coveredSince: string | undefined, now: Date): number | undefined => {
  if (coveredSince === undefined) return undefined;
  const since = Date.parse(coveredSince);
  return Number.isNaN(since) ? undefined : Math.max(0, (now.getTime() - since) / WEEK_MS);
};

export interface ForecastInput {
  readonly units: number;
  readonly weeks: number;
  readonly days: number;
  readonly settings: PredictiveSettings;
}

/** The weekly average and the units expected by the restock day, or undefined when there is too little history to trust. */
export const forecastFor = ({ units, weeks, days, settings }: ForecastInput): Forecast | undefined => {
  if (weeks <= 0 || weeks < settings.minHistoryWeeks) return undefined;
  const weeklyAvg = Math.max(0, units) / weeks;
  const expected = Math.max(0, Math.ceil((weeklyAvg * days * settings.safetyFactor) / DAYS_IN_WEEK - EPSILON));
  return { weeklyAvg, expected, days };
};

export interface BuildInput {
  readonly variants: readonly TrackedVariant[];
  readonly sales: SalesMap;
  readonly settings: PredictiveSettings;
  readonly now: Date;
  /** Days to the restock day (see `daysUntil`). */
  readonly days: number;
  /** When the orders read was cut off: the weeks it covered. Averages use this when it is shorter than the history. */
  readonly coveredWeeks?: number;
}

/** Forecasts for every tracked variant at every enabled location where it has a target. */
export const buildForecasts = ({ variants, sales, settings, now, days, coveredWeeks: covered }: BuildInput): ForecastMap =>
  Object.fromEntries(
    variants
      .filter((v) => v.untracked !== true)
      .flatMap((v) => {
        const weeks = Math.min(historyWeeks(v.createdAt, now, settings.lookbackWeeks), covered ?? Infinity);
        const byLocation = settings.enabledLocationIds.flatMap((locationId) => {
          const forecast = v.targets[locationId] && forecastFor({ units: sales[v.id]?.[locationId] ?? 0, weeks, days, settings });
          return forecast ? [[locationId, forecast] as const] : [];
        });
        return byLocation.length > 0 ? [[v.id, Object.fromEntries(byLocation)] as const] : [];
      }),
  );

/** Units expected to sell by the restock day for a variant at a location, for `suggestTransfers`. */
export const expectedFrom =
  (forecasts: ForecastMap) =>
  (variantId: string, locationId: string): number | undefined =>
    forecasts[variantId]?.[locationId]?.expected;
