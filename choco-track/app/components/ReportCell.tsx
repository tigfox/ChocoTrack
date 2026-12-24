import type { CellView } from "../domain/tracking";
import { formatWeekly } from "../domain/weeklySales";

export interface CellWeekly {
  /** Average units sold a week at this location; undefined means too little sales history for an estimate. */
  readonly value: number | undefined;
}

const NO_ESTIMATE = "Not enough sales history for an estimate";
const AT_LOCATION = "Average units sold a week at this location over the lookback (Predict Sales)";

/** The count, then (after Predict Sales) the weekly figure to its right in the same smaller, lighter text as the line under Total. */
function CountRow({ children, weekly }: { readonly children: React.ReactNode; readonly weekly: CellWeekly | undefined }) {
  if (!weekly) return <>{children}</>;
  return (
    <div className="inv-count-row">
      {children}
      <span className="inv-weekly" title={weekly.value === undefined ? NO_ESTIMATE : AT_LOCATION}>{formatWeekly(weekly.value)}</span>
    </div>
  );
}

/** One variant at one location: the count, its target, and what is on the way. */
export function ReportCell({ cell, alerts, weekly }: { readonly cell: CellView; readonly alerts: boolean; readonly weekly?: CellWeekly }) {
  // Until setup is finished nothing warns: a low or over cell looks like any other. Counts and targets still show.
  const status = alerts ? cell.status : cell.status === "untracked" ? "untracked" : "ok";
  if (status === "untracked") {
    return (
      <td className="inv-cell">
        <s-stack gap="none">
          {/* A place that holds none and sold none has nothing to report; a stocked or selling one does, target or not. */}
          <CountRow weekly={cell.stocked || (weekly?.value ?? 0) > 0 ? weekly : undefined}>
            <s-text>{cell.stocked ? String(cell.available) : "-"}</s-text>
          </CountRow>
          <s-text color="subdued">no target</s-text>
        </s-stack>
      </td>
    );
  }
  return (
    <td className={`inv-cell inv-${status}`}>
      <s-stack gap="none">
        <CountRow weekly={weekly}>
          <s-text type="strong">{String(cell.available)}</s-text>
        </CountRow>
        <s-text color="subdued">{`min ${cell.min} / max ${cell.max}`}</s-text>
        {cell.incoming > 0 && <s-text color="subdued">{`+${cell.incoming} incoming`}</s-text>}
        {cell.pending > 0 && <s-text color="subdued">{`+${cell.pending} in draft`}</s-text>}
        {status === "low" && !cell.covered && <s-badge tone="critical">Low</s-badge>}
        {status === "low" && cell.covered && <s-badge tone="warning">Low, restock on the way</s-badge>}
        {status === "over" && <s-badge tone="info">Over max</s-badge>}
        {!cell.stocked && <s-text color="subdued">not stocked here</s-text>}
      </s-stack>
    </td>
  );
}
