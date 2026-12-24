import { Fragment } from "react";
import type { Targets } from "../domain/targets";
import { locationWeekly, type WeeklySalesByLocation, type WeeklySalesMap } from "../domain/weeklySales";
import type { Location } from "../domain/types";
import type { InventoryResponse } from "../lib/handleInventory";
import type { ReportGroup } from "../lib/reportRows";
import type { ReportVariant } from "../shopify/trackedCatalog";
import { VariantRow } from "./VariantRow";

const CSS = `
  .inv-scroll { overflow: auto; max-height: max(360px, calc(100vh - 240px)); --inv-product-w: 220px; --inv-total-w: 56px; scroll-padding-left: calc(var(--inv-product-w) + var(--inv-total-w)); scroll-padding-top: 40px; }
  .inv-table { border-collapse: separate; border-spacing: 0; min-width: 100%; font-size: 13px; }
  .inv-table th, .inv-table td { box-sizing: border-box; padding: 8px 12px; border-bottom: 1px solid #e1e3e5; text-align: left; vertical-align: top; }
  .inv-table thead th { position: sticky; top: 0; background: Canvas; z-index: 2; white-space: nowrap; }
  .inv-table .inv-cell { min-width: 120px; white-space: nowrap; }
  .inv-table .inv-edit { min-width: 130px; }
  .inv-table .inv-sticky { position: sticky; left: 0; background: Canvas; z-index: 1; width: var(--inv-product-w); min-width: var(--inv-product-w); max-width: var(--inv-product-w); border-right: 1px solid #e1e3e5; font-weight: normal; overflow-wrap: anywhere; }
  .inv-table .inv-total { position: sticky; left: var(--inv-product-w); background: Canvas; z-index: 1; width: var(--inv-total-w); min-width: var(--inv-total-w); max-width: var(--inv-total-w); padding: 8px 6px; text-align: right; white-space: nowrap; overflow: hidden; font-variant-numeric: tabular-nums; border-right: 1px solid #e1e3e5; box-shadow: 2px 0 4px -2px rgba(0, 0, 0, 0.15); }
  .inv-scroll.inv-wide { --inv-total-w: 72px; }
  .inv-table .inv-weekly { font-size: 11px; font-weight: normal; color: #6d7175; }
  .inv-table .inv-count-row { display: flex; align-items: baseline; gap: 6px; }
  .inv-table thead .inv-sticky, .inv-table thead .inv-total { z-index: 3; font-weight: 600; }
  .inv-table .inv-group td { background: #f6f6f7; font-weight: 600; }
  .inv-table .inv-group-label { position: sticky; left: 0; display: inline-block; max-width: calc(100vw - 120px); }
  .inv-table .inv-low { box-shadow: inset 3px 0 0 #d82c0d; }
  .inv-table .inv-over { box-shadow: inset 3px 0 0 #2c6ecb; }
`;

const TOTAL_TITLE = "Available units in all locations, including hidden ones.";
const WEEKLY_TITLE = " Under it: average units sold a week in all locations over the lookback (Predict Sales).";
const PER_LOCATION_TITLE = " Each location shows its own average beside its count.";

interface Props {
  readonly groups: readonly ReportGroup[];
  /** The columns: visible locations only. */
  readonly locations: readonly Location[];
  /** False while setup is unfinished: no low or over marks on any cell. */
  readonly alerts: boolean;
  /** Without it the table is read-only (the Inventory page); with it every row is editable (Settings). */
  readonly onSave?: (variant: ReportVariant, targets: Targets) => Promise<InventoryResponse>;
  readonly onUntracked?: (variant: ReportVariant, untracked: boolean) => Promise<InventoryResponse>;
  /** Average units sold a week per variant, after Predict Sales. Without it the Total cell shows only the count. */
  readonly weeklySales?: WeeklySalesMap;
  /** The same averages per location, to show beside each count. Without it only the Total line shows. */
  readonly weeklyByLocation?: WeeklySalesByLocation;
  /** Make room under Total for the weekly line, even before Predict Sales has run (so pressing it does not shift the table). */
  readonly roomForWeekly?: boolean;
}

/** Tracked variants down the left, one column per stock location. The table scrolls inside its own box: the header row stays at the top, and Product and Total stay at the left. */
export function InventoryTable({ groups, locations, alerts, onSave, onUntracked, weeklySales, weeklyByLocation, roomForWeekly = false }: Props) {
  return (
    // A scrollable region must be focusable so keyboard-only users can scroll it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={roomForWeekly || weeklySales ? "inv-scroll inv-wide" : "inv-scroll"} tabIndex={0} role="region" aria-label="Inventory by location">
      <style>{CSS}</style>
      <table className="inv-table">
        <thead>
          <tr>
            <th scope="col" className="inv-sticky">Product</th>
            <th scope="col" className="inv-total" title={TOTAL_TITLE + (weeklySales ? WEEKLY_TITLE : "") + (weeklySales && weeklyByLocation ? PER_LOCATION_TITLE : "")}>Total</th>
            {locations.map((l) => (
              <th key={l.id} scope="col">{l.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const grouped = g.rows.length > 1 || g.rows.some((r) => r.label !== "");
            return (
              <Fragment key={g.productId}>
                {grouped && (
                  <tr className="inv-group">
                    <td colSpan={locations.length + 2}>
                      <span className="inv-group-label">{g.truncated ? `${g.productTitle} (more variants than shown)` : g.productTitle}</span>
                    </td>
                  </tr>
                )}
                {g.rows.map((row) => (
                  <VariantRow
                    key={row.variant.id}
                    row={row}
                    productTitle={g.productTitle}
                    showProduct={!grouped}
                    locations={locations}
                    editing={onSave !== undefined}
                    alerts={alerts}
                    {...(weeklySales ? { weekly: { value: weeklySales[row.variant.id] } } : {})}
                    {...(weeklySales && weeklyByLocation ? { weeklyAt: (locationId: string) => locationWeekly(weeklySales, weeklyByLocation, row.variant.id, locationId) } : {})}
                    onSave={(targets) => (onSave ? onSave(row.variant, targets) : Promise.resolve({ ok: false as const, message: 'This table is read-only.' }))}
                    {...(onUntracked ? { onUntracked: (untracked: boolean) => onUntracked(row.variant, untracked) } : {})}
                  />
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
