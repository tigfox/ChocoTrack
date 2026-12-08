import { useState } from "react";
import type { SimulationSettings } from "../domain/simulation";
import type { TrackedState } from "../hooks/useTrackedProducts";
import { postInventory } from "../lib/postInventory";
import { rateLabel, rateOptionValue, RATE_VALUES, ratesFor, simulationChanged, USE_DEFAULT, withRate } from "../lib/simulationForm";
import { fieldChecked, fieldValue } from "../wc";
import { CollapsibleSection } from "./CollapsibleSection";

interface Props {
  /** The tracked products (one rate select each), read when this card is first opened. */
  readonly tracked: TrackedState;
  /** Asks for the tracked products (the card calls it when it is opened). */
  readonly onOpen: () => void;
  readonly simulation: SimulationSettings;
}

/**
 * Dev app only (the route does not render it elsewhere, and the server refuses to save without it). Replaces real order
 * history with made-up weekly sales so the Predictive Inventory screens can be tried without sales. Nothing is written to orders.
 */
export function SimulationCard({ tracked, onOpen, simulation }: Props) {
  const products = tracked.status === "ready" ? tracked.products.map((p) => ({ id: p.id, title: p.title })) : [];
  const [draft, setDraft] = useState<SimulationSettings>(simulation);
  const [saved, setSaved] = useState<SimulationSettings>(simulation);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | undefined>();
  const changed = simulationChanged(draft, saved);

  const save = async () => {
    setBusy(true);
    setMessage(undefined);
    // Rates of products no longer tracked are dropped, but only once the list is known: an unloaded list must not wipe them.
    const toSave = tracked.status === "ready" ? { ...draft, rates: ratesFor(draft.rates, products.map((p) => p.id)) } : draft;
    const result = await postInventory({ intent: "saveSimulation", ...toSave });
    setBusy(false);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) {
      setDraft(toSave);
      setSaved(toSave);
    }
  };

  return (
    <CollapsibleSection heading="Simulate sales (dev app only)" onOpen={onOpen}>
      <s-stack gap="base">
        <s-banner tone="warning" heading="Not real sales">
          While this is on, Predictive Inventory ignores real orders and uses the rates below. It never appears in the production app.
        </s-banner>
        <s-paragraph color="subdued">
          Each week a product sells its rate times each location&apos;s maximum (50% of a maximum of 40 is 20 a week), spread evenly over the week. Predictive
          Inventory must be switched on for a location; the effect shows in Suggest transfers on the Inventory page. An item is included when its stock minus the
          sales expected before the restock day falls below its minimum, so the result depends on the weekday you test on: the day before the restock day only a
          fast seller is included, a few days earlier more are. Nothing is ever sent more than one pack above the maximum.
        </s-paragraph>
        {message && <s-banner tone={message.ok ? "success" : "critical"}>{message.text}</s-banner>}
        <s-checkbox label="Simulate sales" checked={draft.enabled} onChange={(e) => {
          const enabled = fieldChecked(e); // read now: the event is gone by the time React runs the updater
          setDraft((d) => ({ ...d, enabled }));
        }} />
        <s-select label="Rate for products without their own" value={String(draft.defaultRate)} onInput={(e) => {
          const rate = Number(fieldValue(e));
          setDraft((d) => ({ ...d, defaultRate: rate }));
        }}>
          {RATE_VALUES.map((r) => (
            <s-option key={r} value={String(r)}>{rateLabel(r)}</s-option>
          ))}
        </s-select>
        {(tracked.status === "idle" || tracked.status === "loading") && <s-text color="subdued">Loading the tracked products...</s-text>}
        {tracked.status === "error" && <s-text tone="critical">{`The tracked products could not be loaded, so only the default rate can be set. ${tracked.message}`}</s-text>}
        {tracked.status === "ready" && products.length === 0 && <s-text color="subdued">No tracked products yet.</s-text>}
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(240px, 1fr))" gap="base">
          {products.map((p) => (
            <s-select key={p.id} label={p.title} value={rateOptionValue(draft.rates[p.id])} onInput={(e) => {
              const choice = fieldValue(e);
              setDraft((d) => ({ ...d, rates: withRate(d.rates, p.id, choice) }));
            }}>
              <s-option value={USE_DEFAULT}>{`Default (${draft.defaultRate}%)`}</s-option>
              {RATE_VALUES.map((r) => (
                <s-option key={r} value={String(r)}>{rateLabel(r)}</s-option>
              ))}
            </s-select>
          ))}
        </s-grid>
        <div>
          <s-button variant="primary" disabled={!changed || busy} loading={busy} onClick={() => void save()}>Save simulation</s-button>
        </div>
      </s-stack>
    </CollapsibleSection>
  );
}
