/** Predictive Inventory settings: where it is on and the tunables the forecast uses. Saved with the app installation. */
export interface PredictiveSettings {
  /** Locations where the forecast raises the order-up-to level. Off everywhere until the store team turns it on. */
  readonly enabledLocationIds: readonly string[];
  /** Whole weeks of sales averaged. */
  readonly lookbackWeeks: number;
  /** Weeks of expected sales to stock up to (the restock lead time). */
  readonly coverWeeks: number;
  /** Multiplier on expected sales. */
  readonly safetyFactor: number;
  /** Fewer weeks of an item's life than this means no forecast for it. */
  readonly minHistoryWeeks: number;
  /** The order-up-to level never exceeds this multiple of the item's maximum. */
  readonly capMultiple: number;
}

export const PREDICTIVE_LIMITS = {
  lookbackWeeks: { min: 1, max: 8 },
  coverWeeks: { min: 1, max: 12 },
  safetyFactor: { min: 0.5, max: 3 },
  minHistoryWeeks: { min: 1 },
  capMultiple: { min: 1, max: 10 },
} as const;

export const MAX_PREDICTIVE_LOCATIONS = 50;

export const DEFAULT_PREDICTIVE: PredictiveSettings = {
  enabledLocationIds: [],
  lookbackWeeks: 4,
  coverWeeks: 2,
  safetyFactor: 1,
  minHistoryWeeks: 2,
  capMultiple: 2,
};

const isWhole = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
const isInRange = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

/** A message for the first problem with the numbers, or undefined when they are all usable. */
export const validatePredictive = (s: PredictiveSettings): string | undefined => {
  const { lookbackWeeks: look, coverWeeks: cover, safetyFactor: safety, capMultiple: cap } = PREDICTIVE_LIMITS;
  if (!isWhole(s.lookbackWeeks, look.min, look.max)) return `Lookback must be a whole number of weeks from ${look.min} to ${look.max}.`;
  if (!isWhole(s.coverWeeks, cover.min, cover.max)) return `Cover must be a whole number of weeks from ${cover.min} to ${cover.max}.`;
  if (!isInRange(s.safetyFactor, safety.min, safety.max)) return `Safety factor must be from ${safety.min} to ${safety.max}.`;
  if (!isWhole(s.minHistoryWeeks, PREDICTIVE_LIMITS.minHistoryWeeks.min, s.lookbackWeeks)) return 'Minimum history must be a whole number of weeks, at most the lookback.';
  if (!isInRange(s.capMultiple, cap.min, cap.max)) return `The cap must be from ${cap.min} to ${cap.max} times the maximum.`;
  return undefined;
};

export const serializePredictive = (s: PredictiveSettings): string => JSON.stringify(s);

const isLocationGid = (id: unknown): id is string => typeof id === 'string' && /^gid:\/\/shopify\/Location\/\d+$/.test(id);

/** Reads saved settings. Anything missing or invalid is replaced by its default, so a bad save never breaks the app. */
export const parsePredictive = (raw: string | undefined): PredictiveSettings => {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null');
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    return DEFAULT_PREDICTIVE;
  }
  const d = DEFAULT_PREDICTIVE;
  const { lookbackWeeks: look, coverWeeks: cover, safetyFactor: safety, capMultiple: cap } = PREDICTIVE_LIMITS;
  const lookbackWeeks = isWhole(body.lookbackWeeks, look.min, look.max) ? body.lookbackWeeks : d.lookbackWeeks;
  const minHistoryWeeks = isWhole(body.minHistoryWeeks, PREDICTIVE_LIMITS.minHistoryWeeks.min, 99)
    ? Math.min(body.minHistoryWeeks, lookbackWeeks)
    : Math.min(d.minHistoryWeeks, lookbackWeeks);
  const ids = Array.isArray(body.enabledLocationIds) ? body.enabledLocationIds.filter(isLocationGid) : [];
  return {
    enabledLocationIds: [...new Set(ids)].slice(0, MAX_PREDICTIVE_LOCATIONS),
    lookbackWeeks,
    coverWeeks: isWhole(body.coverWeeks, cover.min, cover.max) ? body.coverWeeks : d.coverWeeks,
    safetyFactor: isInRange(body.safetyFactor, safety.min, safety.max) ? body.safetyFactor : d.safetyFactor,
    minHistoryWeeks,
    capMultiple: isInRange(body.capMultiple, cap.min, cap.max) ? body.capMultiple : d.capMultiple,
  };
};
