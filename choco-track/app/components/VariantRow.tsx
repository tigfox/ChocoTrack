import { useEffect, useState } from "react";
import type { Location } from "../domain/types";
import type { Targets } from "../domain/targets";
import { formatWeekly } from "../domain/weeklySales";
import type { InventoryResponse } from "../lib/handleInventory";
import type { ReportRow } from "../lib/reportRows";
import { draftsToTargets, sameTargets, targetsToDrafts, type Drafts } from "../lib/targetDrafts";
import { fieldChecked, fieldValue } from "../wc";
import { ReportCell } from "./ReportCell";

interface Props {
  readonly row: ReportRow;
  readonly productTitle: string;
  /** Show the product name on this row (single-variant products have no group heading). */
  readonly showProduct: boolean;
  readonly locations: readonly Location[];
  readonly editing: boolean;
  /** False while setup is unfinished: cells show no low or over marks. */
  readonly alerts: boolean;
  /** Set after Predict Sales: the estimate shown under Total (undefined value means too little history). */
  readonly weekly?: { readonly value: number | undefined };
  /** Set after Predict Sales when the server sent per-location figures: the estimate for this variant at a location. */
  readonly weeklyAt?: (locationId: string) => number | undefined;
  readonly onSave: (targets: Targets) => Promise<InventoryResponse>;
  /** Switches this variant off for the report (or back on) and saves it straight away. */
  readonly onUntracked?: (untracked: boolean) => Promise<InventoryResponse>;
}

/** Hidden locations keep their targets: drafts cover every location the variant has a target at, visible or not. */
const draftIds = (row: ReportRow, locations: readonly Location[]): readonly string[] => [
  ...new Set([...locations.map((l) => l.id), ...Object.keys(row.variant.targets)]),
];

export function VariantRow({ row, productTitle, showProduct, locations, editing, alerts, weekly, weeklyAt, onSave, onUntracked }: Props) {
  const { variant } = row;
  const ids = draftIds(row, locations);
  const [drafts, setDrafts] = useState<Drafts>(() => targetsToDrafts(variant.targets, ids));
  const [problem, setProblem] = useState<{ locationId?: string; message: string } | undefined>();
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);

  // Start again from what Shopify holds when editing begins or after a save.
  useEffect(() => {
    setDrafts(targetsToDrafts(variant.targets, draftIds(row, locations)));
    setProblem(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant.targets, variant.digest, editing]);

  const parsed = draftsToTargets(drafts);
  const dirty = !parsed.ok || !sameTargets(parsed.targets, variant.targets);

  const setField = (locationId: string, field: "min" | "max", value: string) =>
    setDrafts((prev) => ({ ...prev, [locationId]: { ...(prev[locationId] ?? { min: "", max: "" }), [field]: value } }));

  const save = async () => {
    if (!parsed.ok) {
      setProblem({ locationId: parsed.locationId, message: parsed.message });
      return;
    }
    setSaving(true);
    setProblem(undefined);
    const result = await onSave(parsed.targets);
    setSaving(false);
    if (!result.ok) setProblem({ message: result.message });
  };

  const untracked = variant.untracked === true;
  const switchTracking = async (off: boolean) => {
    if (!onUntracked) return;
    setSwitching(true);
    setProblem(undefined);
    const result = await onUntracked(off);
    setSwitching(false);
    if (!result.ok) setProblem({ message: result.message });
  };

  const name = showProduct || row.label === "" ? productTitle : row.label;
  const detail = showProduct && row.label !== "" ? row.label : "";

  return (
    <tr style={untracked ? { opacity: 0.55 } : undefined}>
      <th scope="row" className="inv-sticky">
        <s-stack gap="none">
          <s-text type="strong">{name}</s-text>
          {detail !== "" && <s-text color="subdued">{detail}</s-text>}
          <s-text color="subdued">{variant.sku}</s-text>
          {editing && (
            <s-stack direction="inline" gap="small-200">
              <s-button variant="primary" disabled={!dirty || saving} loading={saving} onClick={() => void save()}>Save</s-button>
              <s-button disabled={!dirty || saving} onClick={() => setDrafts(targetsToDrafts(variant.targets, ids))}>Reset</s-button>
            </s-stack>
          )}
          {onUntracked && (
            <s-checkbox
              label="Untracked"
              details={untracked ? "Hidden and not alerted on." : undefined}
              checked={untracked}
              disabled={switching}
              onChange={(e) => {
                const off = fieldChecked(e); // read now: the event is gone by the time React runs any updater
                void switchTracking(off);
              }}
            />
          )}
          {problem && !problem.locationId && <s-text tone="critical">{problem.message}</s-text>}
        </s-stack>
      </th>
      <td className="inv-total">{row.total}{weekly && <div className="inv-weekly" {...(weekly.value === undefined ? { title: "Not enough sales history for an estimate" } : {})}>{formatWeekly(weekly.value)}</div>}</td>
      {locations.map((l) => {
        const cell = row.cells[l.id];
        if (!editing || !cell) return cell ? <ReportCell key={l.id} cell={cell} alerts={alerts} {...(weeklyAt ? { weekly: { value: weeklyAt(l.id) } } : {})} /> : <td key={l.id} />;
        const draft = drafts[l.id] ?? { min: "", max: "" };
        const error = problem?.locationId === l.id ? problem.message : undefined;
        return (
          <td key={l.id} className="inv-cell inv-edit">
            <s-stack gap="small-200">
              <s-text color="subdued">{`${cell.available} available`}</s-text>
              <s-number-field label={`${l.name} minimum`} labelAccessibilityVisibility="exclusive" placeholder="Min" min={0} value={draft.min} error={error} onInput={(e) => setField(l.id, "min", fieldValue(e))} />
              <s-number-field label={`${l.name} maximum`} labelAccessibilityVisibility="exclusive" placeholder="Max" min={0} value={draft.max} onInput={(e) => setField(l.id, "max", fieldValue(e))} />
            </s-stack>
          </td>
        );
      })}
    </tr>
  );
}
