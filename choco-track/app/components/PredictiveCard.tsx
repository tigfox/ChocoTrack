import { useState } from "react";
import { PREDICTIVE_LIMITS, WEEKDAYS, type PredictiveSettings } from "../domain/predictive";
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

type NumberKey = "lookbackWeeks" | "safetyFactor" | "minHistoryWeeks";

const FIELDS: ReadonlyArray<{ key: NumberKey; label: string; details: string; min: number; max?: number; step: number }> = [
  { key: "lookbackWeeks", label: "Lookback (weeks)", details: "Weeks of past sales averaged.", ...PREDICTIVE_LIMITS.lookbackWeeks, step: 1 },
  { key: "safetyFactor", label: "Safety factor", details: "Multiplies the expected sales. 1.2 adds a 20% buffer.", ...PREDICTIVE_LIMITS.safetyFactor, step: 0.1 },
  { key: "minHistoryWeeks", label: "Minimum history (weeks)", details: "Newer items than this get no forecast.", min: 1, step: 1 },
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
          Every location should be stocked between its minimum and maximum on the restock day. Where this is on, a suggested transfer also includes items expected to
          fall below their minimum by then, using the average weekly sales at that location (spread evenly over the week), and aims for the maximum on that day. It never
          puts an item more than one pack above its maximum. Sales come from fulfilled orders, and are read only when you open Suggest transfers.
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
              onChange={(e) => {
                const on = fieldChecked(e); // read now: the event is gone by the time React runs the updater
                setDraft((d) => ({ ...d, enabledLocationIds: setLocation(d.enabledLocationIds, l.id, on) }));
              }}
            />
          ))}
        </s-stack>
        <s-select label="Restock day" details="The day every location should be stocked by. On that day itself, plans are for the next one." value={draft.restockDay} onInput={(e) => {
          const day = fieldValue(e);
          setDraft((d) => ({ ...d, restockDay: day }));
        }}>
          {WEEKDAYS.map((name, i) => (
            <s-option key={name} value={String(i)}>{name}</s-option>
          ))}
        </s-select>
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
              onInput={(e) => {
                const value = fieldValue(e);
                setDraft((d) => ({ ...d, [f.key]: value }));
              }}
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
