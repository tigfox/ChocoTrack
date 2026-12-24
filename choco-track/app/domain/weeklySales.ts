import { historyWeeks, type SalesMap } from './forecast';
import type { PredictiveSettings } from './predictive';
import type { TrackedVariant } from './tracking';

/** variantId -> average units sold a week across all locations; undefined when there is too little history to trust. */
export type WeeklySalesMap = Readonly<Record<string, number | undefined>>;

export interface WeeklySalesInput {
  readonly variants: readonly TrackedVariant[];
  readonly sales: SalesMap;
  readonly settings: Pick<PredictiveSettings, 'lookbackWeeks' | 'minHistoryWeeks'>;
  readonly now: Date;
  /** When the orders read was cut off: the weeks it covered. Averages use this when it is shorter than the history. */
  readonly coveredWeeks?: number;
}

const sum = (units: Readonly<Record<string, number>> | undefined): number =>
  Object.values(units ?? {}).reduce((total, n) => total + n, 0);

/** Weeks of history to divide by for a variant, or undefined when there is too little to trust (Total and each location share this). */
const weeksFor = (v: TrackedVariant, { settings, now, coveredWeeks }: WeeklySalesInput): number | undefined => {
  const weeks = Math.min(historyWeeks(v.createdAt, now, settings.lookbackWeeks), coveredWeeks ?? Infinity);
  return weeks <= 0 || weeks < settings.minHistoryWeeks ? undefined : weeks;
};

const counted = (input: WeeklySalesInput): readonly TrackedVariant[] => input.variants.filter((v) => v.untracked !== true);

/**
 * Units sold a week for each tracked variant, over every location (like the Total column). Averaged over the lookback, or over
 * the variant's exact age when it is younger; under the minimum history there is no estimate.
 */
export const weeklySalesByVariant = (input: WeeklySalesInput): WeeklySalesMap =>
  Object.fromEntries(
    counted(input).map((v) => {
      const weeks = weeksFor(v, input);
      return [v.id, weeks === undefined ? undefined : Math.max(0, sum(input.sales[v.id])) / weeks] as const;
    }),
  );

/** variantId -> locationId -> average units sold a week there. Only locations that sold something appear; see `locationWeekly`. */
export type WeeklySalesByLocation = Readonly<Record<string, Readonly<Record<string, number>>>>;

/**
 * The same averages as `weeklySalesByVariant`, one per location instead of added together (they add up to it before rounding, unless a location had net returns: Total nets those against other locations' sales, while each location, like Suggest transfers, never goes below zero).
 * A variant under the minimum history gets an empty entry. A location that sold nothing, or only had returns, is left out.
 */
export const weeklySalesByLocation = (input: WeeklySalesInput): WeeklySalesByLocation =>
  Object.fromEntries(
    counted(input).map((v) => {
      const weeks = weeksFor(v, input);
      const perWeek = Object.entries(input.sales[v.id] ?? {})
        .filter(([, units]) => weeks !== undefined && units > 0)
        .map(([locationId, units]) => [locationId, units / (weeks ?? 1)] as const);
      return [v.id, Object.fromEntries(perWeek)] as const;
    }),
  );

/**
 * The figure for one cell: the location's average, zero when it sold nothing, and undefined (shown as `-`) when the item has no
 * estimate (too little history, or not part of the read).
 */
export const locationWeekly = (
  weekly: WeeklySalesMap,
  byLocation: WeeklySalesByLocation,
  variantId: string,
  locationId: string,
): number | undefined => (weekly[variantId] === undefined ? undefined : (byLocation[variantId]?.[locationId] ?? 0));

/** The label under the Total count: `≈12/wk`, `<1/wk`, `0/wk`, or `-` when there is no estimate. */
export const formatWeekly = (weekly: number | undefined): string => {
  if (weekly === undefined) return '-';
  if (weekly <= 0) return '0/wk';
  const rounded = Math.round(weekly);
  return rounded < 1 ? '<1/wk' : `≈${rounded}/wk`;
};
