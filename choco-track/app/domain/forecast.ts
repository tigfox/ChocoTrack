import type { PredictiveSettings } from './predictive';
import type { TrackedVariant } from './tracking';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
/** Guards against floating point noise (3 * 1.0000000001 must not round up to 4). */
const EPSILON = 1e-9;

/** Units sold in the lookback window: variantId -> locationId -> units. */
export type SalesMap = Readonly<Record<string, Readonly<Record<string, number>>>>;

export interface Forecast {
  /** Average units sold a week at this location. */
  readonly weeklyAvg: number;
  /** The level a transfer fills up to, in place of the maximum. Never below the maximum. */
  readonly orderUpTo: number;
}

/** variantId -> locationId -> forecast. Present only where Predictive Inventory applies. */
export type ForecastMap = Readonly<Record<string, Readonly<Record<string, Forecast>>>>;

/**
 * Whole weeks of history to average: the lookback, or fewer when the item has not existed that long.
 * An unknown creation date counts as a full lookback; a future or unreadable one counts as no history.
 */
export const historyWeeks = (createdAt: string | undefined, now: Date, lookbackWeeks: number): number => {
  if (createdAt === undefined) return lookbackWeeks;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.min(lookbackWeeks, Math.floor((now.getTime() - created) / WEEK_MS)));
};

export interface ForecastInput {
  readonly units: number;
  readonly weeks: number;
  readonly max: number;
  readonly settings: PredictiveSettings;
}

/** The weekly average and the raised level, or undefined when there is too little history to trust. */
export const forecastFor = ({ units, weeks, max, settings }: ForecastInput): Forecast | undefined => {
  if (weeks < 1 || weeks < settings.minHistoryWeeks) return undefined;
  const weeklyAvg = Math.max(0, units) / weeks;
  const projected = Math.ceil(weeklyAvg * settings.coverWeeks * settings.safetyFactor - EPSILON);
  const cap = Math.floor(max * settings.capMultiple + EPSILON);
  return { weeklyAvg, orderUpTo: Math.min(Math.max(max, projected), Math.max(max, cap)) };
};

export interface BuildInput {
  readonly variants: readonly TrackedVariant[];
  readonly sales: SalesMap;
  readonly settings: PredictiveSettings;
  readonly now: Date;
}

/** Forecasts for every tracked variant at every enabled location where it has a target. */
export const buildForecasts = ({ variants, sales, settings, now }: BuildInput): ForecastMap =>
  Object.fromEntries(
    variants
      .filter((v) => v.untracked !== true)
      .flatMap((v) => {
        const weeks = historyWeeks(v.createdAt, now, settings.lookbackWeeks);
        const byLocation = settings.enabledLocationIds.flatMap((locationId) => {
          const target = v.targets[locationId];
          const forecast = target && forecastFor({ units: sales[v.id]?.[locationId] ?? 0, weeks, max: target.max, settings });
          return forecast ? [[locationId, forecast] as const] : [];
        });
        return byLocation.length > 0 ? [[v.id, Object.fromEntries(byLocation)] as const] : [];
      }),
  );

/** The order-up-to level for a variant at a location, for `suggestTransfers`. */
export const orderUpToFrom =
  (forecasts: ForecastMap) =>
  (variantId: string, locationId: string): number | undefined =>
    forecasts[variantId]?.[locationId]?.orderUpTo;
