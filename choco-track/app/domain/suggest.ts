import type { LevelMap, PendingMap, TrackedVariant } from './tracking';

export interface SuggestInput {
  readonly variants: readonly TrackedVariant[];
  readonly levels: LevelMap;
  readonly pending: PendingMap;
  /** Locations that supply stock, in the order they are tried. Everything else is a destination. */
  readonly sourceIds: readonly string[];
  /** Every active location, in display order (destinations are served in this order). */
  readonly locationIds: readonly string[];
  /** Pack size a variant ships in. Quantities are whole multiples of it. Missing, or not a whole number of 1 or more, means 1. */
  readonly multipleOf?: (variant: TrackedVariant) => number;
  /**
   * Predictive Inventory: units expected to sell at a destination between now and the restock day. Where it is given, a
   * destination is also stocked when it would fall below its minimum by then, and fills up to its maximum on that day (never
   * more than one pack above the maximum when the transfer arrives). Undefined means the plain rule.
   */
  readonly expectedSales?: (variantId: string, locationId: string) => number | undefined;
}

export interface TransferLine {
  readonly variantId: string;
  readonly quantity: number;
  /** Set when rounding up to a whole multiple took the destination past its maximum, to avoid leaving it below its minimum. */
  readonly overMax?: true;
  /** The destination is not below its minimum now; it is included because it is expected to be by the restock day. */
  readonly projected?: true;
  /** Units expected to sell at the destination by the restock day. Set on every line planned with a forecast. */
  readonly expectedSales?: number;
  /** Even with this line the destination is expected to be below its minimum on the restock day (the one-pack ceiling or a source's stock stops it). */
  readonly shortByDeadline?: true;
}

export interface SuggestedTransfer {
  readonly originId: string;
  readonly destinationId: string;
  readonly lines: readonly TransferLine[];
}

export interface Shortfall {
  readonly variantId: string;
  readonly destinationId: string;
  /** How much of the need to reach the maximum no source could cover. */
  readonly quantity: number;
  /** The destination is still below its minimum after the suggested transfers. */
  readonly stillLow: boolean;
}

/** Expected to be below its minimum on the restock day, but already at or above the most the shelf should hold, so nothing can be sent. */
export interface HeldBack {
  readonly variantId: string;
  readonly destinationId: string;
  /** Units expected to sell by the restock day. */
  readonly expectedSales: number;
}

/** A tracked variant with a target at a destination where it is not stocked in Shopify, so it cannot be put on a transfer there. */
export interface NotStocked {
  readonly variantId: string;
  readonly destinationId: string;
}

export interface SuggestResult {
  readonly transfers: readonly SuggestedTransfer[];
  readonly shortfalls: readonly Shortfall[];
  /** Left off when there is nothing to report. */
  readonly heldBack?: readonly HeldBack[];
  /** Left off when there is nothing to report. */
  readonly notStocked?: readonly NotStocked[];
}

interface Give {
  readonly variantId: string;
  readonly originId: string;
  readonly destinationId: string;
  readonly quantity: number;
  readonly overMax: boolean;
  readonly projected: boolean;
  readonly expected: number | undefined;
  readonly shortByDeadline: boolean;
}

interface Plan {
  /** What each source can still give this variant (its available stock above its own minimum). */
  readonly surplus: Readonly<Record<string, number>>;
  readonly gives: readonly Give[];
  readonly shortfalls: readonly Shortfall[];
  readonly heldBack: readonly HeldBack[];
  readonly notStocked: readonly NotStocked[];
}

const usableMultiple = (m: number): number => (Number.isInteger(m) && m >= 1 ? m : 1);

const floorTo = (n: number, m: number): number => Math.floor(n / m) * m;

/** A source gives whole multiples only, so what it has above its own minimum is rounded down. */
const initialSurplus = (v: TrackedVariant, levels: LevelMap, sourceIds: readonly string[], m: number): Record<string, number> =>
  Object.fromEntries(
    sourceIds.map((id) => [id, floorTo(Math.max(0, (levels[v.id]?.[id]?.available ?? 0) - (v.targets[id]?.min ?? 0)), m)]),
  );

/**
 * The amount to aim for: the most whole multiples that stay within the maximum. If that would leave the
 * destination below its minimum, the smallest whole number of multiples that reaches the minimum instead.
 */
const aim = (have: number, min: number, max: number, m: number): { quantity: number; overMax: boolean } => {
  const withinMax = floorTo(max - have, m);
  if (have + withinMax >= min) return { quantity: withinMax, overMax: false };
  return { quantity: Math.ceil((min - have) / m) * m, overMax: true };
};

/**
 * With a forecast: aim for the maximum on the restock day, which is `max + expected` on arrival, but never more than one pack
 * above the maximum. If rounding down to whole packs leaves the restock day below the minimum, one more pack is added when the
 * ceiling allows it; otherwise the most the ceiling allows is sent.
 */
const aimForecast = (have: number, expected: number, min: number, max: number, m: number): { quantity: number; overMax: boolean } => {
  const ceiling = max + m;
  const rounded = Math.max(0, floorTo(Math.min(max + expected, ceiling) - have, m));
  const needsMore = have + rounded - expected < min;
  const quantity = needsMore ? (have + rounded + m <= ceiling ? rounded + m : Math.max(rounded, floorTo(ceiling - have, m))) : rounded;
  return { quantity, overMax: have + quantity - expected > max };
};

/** Takes `need` from the sources in order, returning what was taken and the surplus left. */
const draw = (need: number, surplus: Plan['surplus'], sourceIds: readonly string[]) =>
  sourceIds.reduce(
    (acc, originId) => {
      const take = Math.min(acc.remaining, acc.surplus[originId] ?? 0);
      return take === 0
        ? acc
        : {
            remaining: acc.remaining - take,
            surplus: { ...acc.surplus, [originId]: (acc.surplus[originId] ?? 0) - take },
            taken: [...acc.taken, { originId, quantity: take }],
          };
    },
    { remaining: need, surplus, taken: [] as ReadonlyArray<{ originId: string; quantity: number }> },
  );

/** Stock at a destination plus what is already on the way to it. */
const haveAt = (v: TrackedVariant, input: SuggestInput, destinationId: string): number =>
  (input.levels[v.id]?.[destinationId]?.available ?? 0) +
  (input.levels[v.id]?.[destinationId]?.incoming ?? 0) +
  (input.pending[v.id]?.[destinationId] ?? 0);

/**
 * Destinations already below their minimum come first, so a shared source's stock goes to what is out now before it goes to
 * what is only expected to run short. Otherwise the order is the destinations' own.
 */
const byUrgency = (v: TrackedVariant, input: SuggestInput, destinations: readonly string[]): readonly string[] => {
  const lowNow = (id: string): boolean => {
    const target = v.targets[id];
    return target !== undefined && haveAt(v, input, id) < target.min;
  };
  return [...destinations.filter(lowNow), ...destinations.filter((id) => !lowNow(id))];
};

const planVariant = (v: TrackedVariant, input: SuggestInput, destinations: readonly string[]): Plan => {
  const m = usableMultiple(input.multipleOf?.(v) ?? 1);
  return byUrgency(v, input, destinations).reduce<Plan>(
    (plan, destinationId) => {
      const target = v.targets[destinationId];
      if (!target) return plan;
      // A variant Shopify has no stock record for at the destination cannot be added to a transfer there.
      if (input.levels[v.id]?.[destinationId] === undefined) return { ...plan, notStocked: [...plan.notStocked, { variantId: v.id, destinationId }] };
      const have = haveAt(v, input, destinationId);
      const expected = input.expectedSales?.(v.id, destinationId);
      const coming = expected ?? 0;
      if (have >= target.min && have - coming >= target.min) return plan;
      const aimed = expected === undefined ? aim(have, target.min, target.max, m) : aimForecast(have, expected, target.min, target.max, m);
      const { quantity: wanted } = aimed;
      if (expected !== undefined && wanted === 0) {
        return { ...plan, heldBack: [...plan.heldBack, { variantId: v.id, destinationId, expectedSales: expected }] };
      }
      const drawn = draw(wanted, plan.surplus, input.sourceIds);
      const received = wanted - drawn.remaining;
      const overMax = aimed.overMax && have + received - coming > target.max;
      const stillLow = have + received - coming < target.min;
      return {
        surplus: drawn.surplus,
        gives: [
          ...plan.gives,
          ...drawn.taken.map((t) => ({
            variantId: v.id,
            destinationId,
            overMax: expected === undefined ? aimed.overMax && have + received > target.max : overMax,
            projected: expected !== undefined && have >= target.min,
            expected,
            shortByDeadline: expected !== undefined && stillLow,
            ...t,
          })),
        ],
        shortfalls:
          drawn.remaining > 0
            ? [...plan.shortfalls, { variantId: v.id, destinationId, quantity: drawn.remaining, stillLow }]
            : plan.shortfalls,
        heldBack: plan.heldBack,
        notStocked: plan.notStocked,
      };
    },
    { surplus: initialSurplus(v, input.levels, input.sourceIds, m), gives: [], shortfalls: [], heldBack: [], notStocked: [] },
  );
};

/**
 * Suggests transfers that bring every destination below its minimum back up to its maximum (or, with a forecast, every
 * destination expected to be below its minimum on the restock day).
 * Stock already incoming or in draft transfers counts. A source never gives more than it has above its own
 * minimum (a source with no target can give all of it). Whatever sources cannot cover is reported as a shortfall.
 */
export const suggestTransfers = (input: SuggestInput): SuggestResult => {
  const destinations = input.locationIds.filter((id) => !input.sourceIds.includes(id));
  const plans = input.variants.map((v) => planVariant(v, input, destinations));
  const gives = plans.flatMap((p) => p.gives);
  const transfers = input.sourceIds.flatMap((originId) =>
    destinations.flatMap((destinationId): SuggestedTransfer[] => {
      const lines = gives
        .filter((g) => g.originId === originId && g.destinationId === destinationId)
        .map(({ variantId, quantity, overMax, projected, expected, shortByDeadline }): TransferLine => ({
          variantId,
          quantity,
          ...(overMax ? { overMax: true as const } : {}),
          ...(projected ? { projected: true as const } : {}),
          ...(expected !== undefined ? { expectedSales: expected } : {}),
          ...(shortByDeadline ? { shortByDeadline: true as const } : {}),
        }));
      return lines.length > 0 ? [{ originId, destinationId, lines }] : [];
    }),
  );
  const heldBack = plans.flatMap((p) => p.heldBack);
  const notStocked = plans.flatMap((p) => p.notStocked);
  return {
    transfers,
    shortfalls: plans.flatMap((p) => p.shortfalls),
    ...(heldBack.length > 0 ? { heldBack } : {}),
    ...(notStocked.length > 0 ? { notStocked } : {}),
  };
};
