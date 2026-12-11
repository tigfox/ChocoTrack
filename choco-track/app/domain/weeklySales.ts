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

/**
 * Units sold a week for each tracked variant, over every location (like the Total column). Averaged over the lookback, or over
 * the variant's exact age when it is younger; under the minimum history there is no estimate.
 */
export const weeklySalesByVariant = ({ variants, sales, settings, now, coveredWeeks }: WeeklySalesInput): WeeklySalesMap =>
  Object.fromEntries(
    variants
      .filter((v) => v.untracked !== true)
      .map((v) => {
        const weeks = Math.min(historyWeeks(v.createdAt, now, settings.lookbackWeeks), coveredWeeks ?? Infinity);
        const estimate = weeks <= 0 || weeks < settings.minHistoryWeeks ? undefined : Math.max(0, sum(sales[v.id])) / weeks;
        return [v.id, estimate] as const;
      }),
  );

/** The label under the Total count: `≈12/wk`, `<1/wk`, `0/wk`, or `-` when there is no estimate. */
export const formatWeekly = (weekly: number | undefined): string => {
  if (weekly === undefined) return '-';
  if (weekly <= 0) return '0/wk';
  const rounded = Math.round(weekly);
  return rounded < 1 ? '<1/wk' : `≈${rounded}/wk`;
};
