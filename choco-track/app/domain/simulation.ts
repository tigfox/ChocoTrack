import type { SalesMap } from './forecast';
import type { TrackedVariant } from './tracking';

/**
 * Simulated sales, for trying Predictive Inventory in a store with no real sales history. Only ever used where the
 * server says simulation is available (the dev app); it replaces the sales read and writes nothing to Shopify.
 */
export interface SimulationSettings {
  readonly enabled: boolean;
  /** Weekly sales as a whole percentage of each location's maximum, for a product with no rate of its own. */
  readonly defaultRate: number;
  /** productId -> weekly sales as a percentage of each location's maximum. */
  readonly rates: Readonly<Record<string, number>>;
}

export const DEFAULT_SIMULATION: SimulationSettings = { enabled: false, defaultRate: 15, rates: {} };

/** The rates the panel offers; any whole percentage from 0 to 100 is accepted. */
export const RATE_CHOICES = [0, 15, 50, 90] as const;
export const MAX_SIMULATED_PRODUCTS = 2000;

const isRate = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100;
const isProductGid = (id: string): boolean => /^gid:\/\/shopify\/Product\/\d+$/.test(id);

export const validateSimulation = (s: SimulationSettings): string | undefined => {
  if (!isRate(s.defaultRate)) return 'The default rate must be a whole percentage from 0 to 100.';
  const entries = Object.entries(s.rates);
  if (entries.length > MAX_SIMULATED_PRODUCTS) return 'Too many products.';
  if (!entries.every(([, rate]) => isRate(rate))) return 'Each rate must be a whole percentage from 0 to 100.';
  return undefined;
};

export const serializeSimulation = (s: SimulationSettings): string => JSON.stringify(s);

/** Reads saved settings; anything missing or invalid becomes its default. */
export const parseSimulation = (raw: string | undefined): SimulationSettings => {
  try {
    const body: unknown = JSON.parse(raw ?? 'null');
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return DEFAULT_SIMULATION;
    const o = body as Record<string, unknown>;
    const rates = typeof o.rates === 'object' && o.rates !== null && !Array.isArray(o.rates) ? Object.entries(o.rates) : [];
    return {
      enabled: o.enabled === true,
      defaultRate: isRate(o.defaultRate) ? o.defaultRate : DEFAULT_SIMULATION.defaultRate,
      rates: Object.fromEntries(rates.filter(([id, rate]) => isProductGid(id) && isRate(rate)).slice(0, MAX_SIMULATED_PRODUCTS)),
    };
  } catch {
    return DEFAULT_SIMULATION;
  }
};

/** Units "sold" over `weeks`: each week, the product's rate times each location's maximum, for every location with a target. */
export const simulatedSales = ({ variants, settings, weeks }: { variants: readonly TrackedVariant[]; settings: SimulationSettings; weeks: number }): SalesMap =>
  Object.fromEntries(
    variants
      .filter((v) => v.untracked !== true)
      .flatMap((v) => {
        const rate = settings.rates[v.productId] ?? settings.defaultRate;
        const byLocation = Object.entries(v.targets).map(([locationId, target]) => [locationId, Math.round((rate / 100) * target.max * weeks)] as const);
        return byLocation.length > 0 ? [[v.id, Object.fromEntries(byLocation)] as const] : [];
      }),
  );

/** Simulated history reaches back the full lookback, so a freshly imported store's variants are not treated as new. */
export const withoutAge = (variants: readonly TrackedVariant[]): readonly TrackedVariant[] =>
  variants.map((v) => Object.fromEntries(Object.entries(v).filter(([key]) => key !== 'createdAt')) as unknown as TrackedVariant);
