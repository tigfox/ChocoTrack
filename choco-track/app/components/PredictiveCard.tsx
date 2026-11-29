import { useState } from "react";
import { PREDICTIVE_LIMITS, type PredictiveSettings } from "../domain/predictive";
import type { Location } from "../domain/types";
import { postInventory } from "../lib/postInventory";
import { draftChanged, fromDraft, setLocation, toDraft, type PredictiveDraft } from "../lib/predictiveForm";
import { fieldChecked, fieldValue } from "../wc";
import { CollapsibleSection } from "./CollapsibleSection";

interface Props {
  readonly locations: readonly Location[];
  /** Source locations supply stock and are never forecast, so they are not offered. */
  readonly sourceIds: readonly string[];
  readonly predictive: PredictiveSettings;
}

type NumberKey = "lookbackWeeks" | "coverWeeks" | "safetyFactor" | "minHistoryWeeks" | "capMultiple";

const FIELDS: ReadonlyArray<{ key: NumberKey; label: string; details: string; min: number; max?: number; step: number }> = [
  { key: "lookbackWeeks", label: "Lookback (weeks)", details: "Weeks of past sales averaged.", ...PREDICTIVE_LIMITS.lookbackWeeks, step: 1 },
  { key: "coverWeeks", label: "Cover (weeks)", details: "Weeks of expected sales to stock up to.", ...PREDICTIVE_LIMITS.coverWeeks, step: 1 },
  { key: "safetyFactor", label: "Safety factor", details: "Multiplies expected sales. 1.2 adds a 20% buffer.", ...PREDICTIVE_LIMITS.safetyFactor, step: 0.1 },
  { key: "minHistoryWeeks", label: "Minimum history (weeks)", details: "Newer items than this get no forecast.", min: 1, step: 1 },
  { key: "capMultiple", label: "Cap (times the maximum)", details: "A forecast never fills past this multiple of the maximum.", ...PREDICTIVE_LIMITS.capMultiple, step: 0.5 },
];

/** Turns on Predictive Inventory per location and sets the numbers the forecast uses. */
export function PredictiveCard({ locations, sourceIds, predictive }: Props) {
  const [draft, setDraft] = useState<PredictiveDraft>(() => toDraft(predictive));
  const [saved, setSaved] = useState<PredictiveDraft>(draft);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | undefined>();
  const destinations = locations.filter((l) => !sourceIds.includes(l.id));
  const checked = fromDraft(draft);
  const changed = draftChanged(draft, saved);

  const save = async () => {
    if (!checked.ok) return;
    setBusy(true);
    setMessage(undefined);
    const result = await postInventory({ intent: "savePredictive", ...checked.settings });
    setBusy(false);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) setSaved(draft);
  };

  return (
    <CollapsibleSection heading="Predictive Inventory">
      <s-stack gap="base">
        <s-paragraph color="subdued">
          Where this is on, a suggested transfer fills a location up to the sales it expects (its average weekly sales times the cover weeks) when that is more than the
          maximum. A location is still only restocked once it is below its minimum. Sales come from fulfilled orders at that location.
        </s-paragraph>
        {message && <s-banner tone={message.ok ? "success" : "critical"}>{message.text}</s-banner>}
        <s-stack gap="small-200">
          <s-text color="subdued">Turn on for</s-text>
          {destinations.length === 0 && <s-text color="subdued">Every location is a transfer source. Choose destinations in Transfer sources.</s-text>}
          {destinations.map((l) => (
            <s-checkbox
              key={l.id}
              label={l.name}
              checked={draft.enabledLocationIds.includes(l.id)}
              onChange={(e) => setDraft((d) => ({ ...d, enabledLocationIds: setLocation(d.enabledLocationIds, l.id, fieldChecked(e)) }))}
            />
          ))}
        </s-stack>
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(180px, 1fr))" gap="base">
          {FIELDS.map((f) => (
            <s-number-field
              key={f.key}
              label={f.label}
              details={f.details}
              min={f.min}
              {...(f.max !== undefined ? { max: f.max } : {})}
              step={f.step}
              value={draft[f.key]}
              onInput={(e) => setDraft((d) => ({ ...d, [f.key]: fieldValue(e) }))}
            />
          ))}
        </s-grid>
        {!checked.ok && <s-text tone="critical">{checked.error}</s-text>}
        <div>
          <s-button variant="primary" disabled={!changed || !checked.ok || busy} loading={busy} onClick={() => void save()}>
            Save Predictive Inventory
          </s-button>
        </div>
      </s-stack>
    </CollapsibleSection>
  );
}
