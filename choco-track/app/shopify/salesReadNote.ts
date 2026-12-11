import type { StopReason } from './salesHistory';
import { READ_LIMITS } from './salesHistory';

interface ReadFacts {
  readonly truncated: boolean;
  readonly stopped?: StopReason;
  readonly slowedMs?: number;
}

const WHY: Readonly<Record<StopReason, string>> = {
  time: `the read took longer than ${READ_LIMITS.seconds} seconds`,
  pages: `the read reached its limit of ${READ_LIMITS.maxOrders.toLocaleString('en-US')} orders`,
  throttled: "Shopify's rate limit kept the read from finishing",
};

const slowedNote = (ms: number): string => {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return `Shopify's rate limit slowed the order read by about ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
};

/**
 * What the store team should know about an order read: that it stopped before the end of the period (and how far back it got),
 * and that Shopify's rate limit slowed it. `who` names the feature ("Weekly sales"); `coveredDays` is the span actually read.
 */
export const salesReadNote = (read: ReadFacts, who: string, coveredDays?: number): string | undefined => {
  const parts = [
    ...(read.truncated && read.stopped
      ? [
          `${who} could not read the whole period: ${WHY[read.stopped]}.`,
          coveredDays !== undefined
            ? `It covers the last ${Math.max(1, Math.round(coveredDays))} days, so the figures use just those days.`
            : 'The figures may be lower than they really are.',
        ]
      : []),
    ...(read.slowedMs ? [slowedNote(read.slowedMs)] : []),
  ];
  return parts.length === 0 ? undefined : parts.join(' ');
};
