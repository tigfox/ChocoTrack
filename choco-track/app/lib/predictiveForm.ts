import { validatePredictive, type PredictiveSettings } from '../domain/predictive';

/** The Predictive Inventory form as typed: numbers stay text until they are saved. */
export interface PredictiveDraft {
  readonly enabledLocationIds: readonly string[];
  readonly lookbackWeeks: string;
  readonly coverWeeks: string;
  readonly safetyFactor: string;
  readonly minHistoryWeeks: string;
  readonly capMultiple: string;
}

export const toDraft = (s: PredictiveSettings): PredictiveDraft => ({
  enabledLocationIds: s.enabledLocationIds,
  lookbackWeeks: String(s.lookbackWeeks),
  coverWeeks: String(s.coverWeeks),
  safetyFactor: String(s.safetyFactor),
  minHistoryWeeks: String(s.minHistoryWeeks),
  capMultiple: String(s.capMultiple),
});

const NUMBERS = ['lookbackWeeks', 'coverWeeks', 'safetyFactor', 'minHistoryWeeks', 'capMultiple'] as const;

/** A blank or unreadable number is an error, never a silent zero. */
export const fromDraft = (d: PredictiveDraft): { ok: true; settings: PredictiveSettings } | { ok: false; error: string } => {
  const parsed = NUMBERS.map((k) => (d[k].trim() === '' ? Number.NaN : Number(d[k])));
  const [lookbackWeeks = Number.NaN, coverWeeks = Number.NaN, safetyFactor = Number.NaN, minHistoryWeeks = Number.NaN, capMultiple = Number.NaN] = parsed;
  const settings: PredictiveSettings = { enabledLocationIds: d.enabledLocationIds, lookbackWeeks, coverWeeks, safetyFactor, minHistoryWeeks, capMultiple };
  const error = validatePredictive(settings);
  return error ? { ok: false, error } : { ok: true, settings };
};

export const setLocation = (ids: readonly string[], id: string, on: boolean): readonly string[] =>
  on ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id);

export const draftChanged = (a: PredictiveDraft, b: PredictiveDraft): boolean =>
  NUMBERS.some((k) => a[k] !== b[k]) ||
  a.enabledLocationIds.length !== b.enabledLocationIds.length ||
  a.enabledLocationIds.some((id) => !b.enabledLocationIds.includes(id));
