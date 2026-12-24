import { useEffect, useMemo, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import type { ForecastMap } from "../domain/forecast";
import { WEEKDAYS } from "../domain/predictive";
import { resolveSetup, type SetupAction } from "../domain/setup";
import { isMonitored, lowSummary, productsWithoutTargets } from "../domain/tracking";
import { notifyAlertsChanged } from "../lib/alertsChanged";
import { browserStorage } from "../lib/browserStorage";
import type { CreatedTransfer, InventoryResponse } from "../lib/handleInventory";
import { planTransfers } from "../lib/planTransfers";
import { postInventory } from "../lib/postInventory";
import { createLatest } from "../lib/latestOnly";
import { requestForecasts } from "../lib/requestForecasts";
import { readPreferences, writePreferences } from "../lib/preferences";
import { buildReportGroups, limitGroups } from "../lib/reportRows";
import { setupFacts } from "../lib/setupFacts";
import { addPending, mergeLevels, reconcileProducts } from "../lib/reportState";
import type { InventoryReport } from "../shopify/trackedCatalog";
import { fieldChecked, fieldValue } from "../wc";
import { usePredictSales } from "../hooks/usePredictSales";
import { PredictSalesBanner, PredictSalesDialog } from "./PredictSalesDialog";
import { SetupGuide } from "./SetupGuide";
import { InventoryTable } from "./InventoryTable";
import { SuggestedTransfersModal } from "./SuggestedTransfersModal";

const ROW_PAGE = 100;
const NOOP = () => undefined;

interface Props {
  readonly report: InventoryReport | undefined;
  readonly error: string | undefined;
  /** The store name, for links to Shopify admin pages. */
  readonly shopHandle?: string;
}

export function InventoryView({ report, error, shopHandle }: Props) {
  const { revalidate, state } = useRevalidator();
  if (!report) {
    return (
      <s-page heading="Inventory" inlineSize="large">
        <s-banner tone="critical" heading="Couldn't load inventory">
          {error ?? "Something went wrong. Please try again."}
          <s-button slot="secondary-actions" loading={state !== "idle"} onClick={() => void revalidate()}>Try again</s-button>
        </s-banner>
      </s-page>
    );
  }
  return <LoadedInventory report={report} shopHandle={shopHandle} refreshing={state !== "idle"} onRefresh={() => void revalidate()} />;
}

interface LoadedProps {
  readonly report: InventoryReport;
  readonly shopHandle?: string;
  readonly refreshing: boolean;
  readonly onRefresh: () => void;
}

function LoadedInventory({ report, shopHandle, refreshing, onRefresh }: LoadedProps) {
  const [products, setProducts] = useState(report.products);
  const [levels, setLevels] = useState(report.levels);
  const [pending, setPending] = useState(report.pending);
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<readonly string[]>([]);
  const [limit, setLimit] = useState(ROW_PAGE);
  const [notice, setNotice] = useState<{ tone: "success" | "critical"; text: string } | undefined>();
  const [transfersOpen, setTransfersOpen] = useState(false);
  // Sales are read only when Suggest transfers is opened (an orders read is the expensive part), then kept until Refresh.
  const [forecasts, setForecasts] = useState<ForecastMap>({});
  const [forecastNote, setForecastNote] = useState<string | undefined>();
  const [forecastStatus, setForecastStatus] = useState<"idle" | "loading" | "done">("idle");
  const predictiveOn = report.predictive.enabledLocationIds.length > 0;
  const predictSales = usePredictSales();
  const latestForecast = useRef(createLatest());
  // Set the moment a read starts, before any state update lands, so React's double run of the effect in development reads once.
  const forecastRequested = useRef(false);
  const [storedSetup, setStoredSetup] = useState(report.setup);
  // The setup state the last report carried. A report that carries the same one is not news, so a slow older response
  // cannot undo what a button press just saved.
  const reportSetup = useRef(JSON.stringify(report.setup));
  const [setupBusy, setSetupBusy] = useState<SetupAction | undefined>();
  const [setupError, setSetupError] = useState<string | undefined>();

  // A fresh read replaces the data, keeping what was flagged on or off a moment ago (Shopify's search lags).
  useEffect(() => {
    setProducts((prev) => reconcileProducts(report.products, prev, {}));
    setLevels((prev) => mergeLevels(prev, report.levels));
    setPending(report.pending);
    const incoming = JSON.stringify(report.setup);
    if (incoming !== reportSetup.current) {
      reportSetup.current = incoming;
      setStoredSetup(report.setup);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  useEffect(() => {
    if (!transfersOpen || !predictiveOn || forecastStatus !== "idle") return;
    if (forecastRequested.current) return;
    forecastRequested.current = true;
    const ticket = latestForecast.current.start();
    setForecastStatus("loading");
    void requestForecasts(postInventory).then((result) => {
      if (!latestForecast.current.isCurrent(ticket)) return; // Refresh or a newer request replaced it
      setForecasts(result.forecasts);
      setForecastNote(result.note);
      setForecastStatus("done");
    });
  }, [transfersOpen, predictiveOn, forecastStatus]);

  const refresh = () => {
    latestForecast.current.cancel();
    forecastRequested.current = false;
    setForecasts({});
    setForecastNote(undefined);
    setForecastStatus("idle");
    predictSales.clear();
    onRefresh();
  };

  useEffect(() => {
    setHiddenIds(readPreferences(browserStorage()).hiddenLocationIds ?? []);
  }, []);

  const variants = useMemo(() => products.flatMap((p) => p.variants), [products]);
  // One answer decides whether any alert shows: the sidebar, banners, low marks and Suggest transfers all follow it.
  const facts = useMemo(() => setupFacts({ products, levels, pending, sourceIds: report.sourceIds }), [products, levels, pending, report.sourceIds]);
  const setup = useMemo(() => resolveSetup(storedSetup, facts), [storedSetup, facts]);
  const alerts = setup.alertsEnabled;
  const visibleLocations = report.locations.filter((l) => !hiddenIds.includes(l.id));
  const { groups, rowCount } = buildReportGroups({
    products,
    levels,
    pending,
    locationIds: visibleLocations.map((l) => l.id),
    filters: { search, lowOnly: lowOnly && alerts, showUntargeted: false, showUntracked: false },
  });
  const summary = lowSummary(variants.filter(isMonitored), levels, pending);
  const needTargets = productsWithoutTargets(products);
  const plan = useMemo(
    () => planTransfers({ products, levels, pending, sourceIds: report.sourceIds, locations: report.locations, packSizes: report.packSizes, forecasts }),
    [products, levels, pending, report.sourceIds, report.locations, report.packSizes, forecasts],
  );
  const truncated = products.filter((p) => p.truncated);

  const setHidden = (ids: readonly string[]) => {
    setHiddenIds(ids);
    writePreferences(browserStorage(), { hiddenLocationIds: [...ids] });
  };

  const runSetup = async (action: SetupAction) => {
    setSetupBusy(action);
    setSetupError(undefined);
    const result = await postInventory({ intent: "setup", action });
    setSetupBusy(undefined);
    if (!result.ok) return setSetupError(result.message);
    if (result.setup) setStoredSetup(result.setup);
    notifyAlertsChanged();
  };

  const createTransfers = (route: { originId: string; destinationId: string } | undefined): Promise<InventoryResponse> =>
    postInventory({ intent: "createTransfers", key: crypto.randomUUID(), ...(route ?? {}) });

  const created = (transfers: readonly CreatedTransfer[]) => {
    setPending((prev) => addPending(prev, transfers));
    setNotice({ tone: "success", text: `Created ${transfers.length} draft transfer${transfers.length === 1 ? "" : "s"} in Shopify.` });
  };

  return (
    <s-page heading="Inventory" inlineSize="large">
      {alerts && (
        <s-button slot="primary-action" variant="primary" disabled={Boolean(report.draftsError)} onClick={() => setTransfersOpen(true)}>
          {`Suggest transfers (${plan.transfers.length})`}
        </s-button>
      )}
      <s-button slot="secondary-actions" loading={refreshing} onClick={refresh}>Refresh</s-button>
      {alerts && setup.showTable && products.length > 0 && (
        <s-button slot="secondary-actions" loading={predictSales.loading} disabled={predictSales.loading || refreshing} onClick={predictSales.run}>Predict Sales</s-button>
      )}

      <s-stack gap="base">
        {notice && (
          <s-banner tone={notice.tone} dismissible>{notice.text}</s-banner>
        )}
        <PredictSalesBanner note={predictSales.note} failed={predictSales.failed} onDismiss={predictSales.dismissNote} />
        {setup.showGuide && (
          <SetupGuide
            setup={setup}
            facts={facts}
            busy={setupBusy}
            {...(setupError ? { error: setupError } : {})}
            onSkipTransfers={() => void runSetup("skipTransfers")}
            onTurnOn={() => void runSetup("complete")}
            onDismiss={() => void runSetup("dismissGuide")}
          />
        )}
        {alerts && report.draftsError && <s-banner tone="warning" heading="Transfer suggestions are off">{report.draftsError}</s-banner>}
        {alerts && summary.variants > 0 && (
          <s-banner tone="critical" heading={`${summary.variants} item${summary.variants === 1 ? " is" : "s are"} below the minimum`}>
            {summary.uncoveredVariants < summary.variants
              ? `${summary.variants - summary.uncoveredVariants} of them already have stock on the way. `
              : ""}
            <s-button slot="secondary-actions" onClick={() => setLowOnly(true)}>Show only low</s-button>
          </s-banner>
        )}
        {alerts && report.sourceIds.length === 0 && summary.variants > 0 && (
          <s-banner tone="info" heading="No source locations set">
            Choose the locations that supply stock on the <s-link href="/app/settings">Settings page</s-link> to get transfer suggestions.
          </s-banner>
        )}
        {alerts && needTargets.length > 0 && (
          <s-banner tone="warning" heading={`${needTargets.length} tracked product${needTargets.length === 1 ? " has" : "s have"} no targets yet`}>
            {needTargets.map((p) => p.title).join(", ")}
            <s-button slot="secondary-actions" href="/app/settings">Set targets</s-button>
          </s-banner>
        )}
        {alerts && truncated.length > 0 && (
          <s-banner tone="warning" heading="Some products have more variants than the report reads">
            {truncated.map((p) => p.title).join(", ")}
          </s-banner>
        )}

        {setup.showTable && (
        <s-section>
          <s-stack gap="base">
            <s-grid gridTemplateColumns="2fr 1fr" gap="base">
              <s-search-field label="Search" value={search} placeholder="Product, variant or SKU" onInput={(e) => { setSearch(fieldValue(e)); setLimit(ROW_PAGE); }} />
            </s-grid>
            <s-stack direction="inline" gap="large">
              {alerts && <s-checkbox label="Low only" checked={lowOnly} onChange={(e) => setLowOnly(fieldChecked(e))} />}
            </s-stack>
            <s-stack direction="inline" gap="large" alignItems="center">
              <s-text color="subdued">Locations</s-text>
              {report.locations.map((l) => (
                <s-checkbox
                  key={l.id}
                  label={l.name}
                  checked={!hiddenIds.includes(l.id)}
                  onChange={(e) => setHidden(fieldChecked(e) ? hiddenIds.filter((id) => id !== l.id) : [...hiddenIds, l.id])}
                />
              ))}
            </s-stack>
          </s-stack>
        </s-section>
        )}

        {!setup.showTable ? null : products.length === 0 ? (
          <s-section heading="Nothing is tracked yet">
            <s-stack gap="base">
              <s-paragraph>Choose the products to watch in Settings, then set a minimum and maximum for each location.</s-paragraph>
              <div>
                <s-button variant="primary" href="/app/settings">Choose products in Settings</s-button>
              </div>
            </s-stack>
          </s-section>
        ) : rowCount === 0 ? (
          <s-section>
            <s-text color="subdued">No variants match. Clear the search or the filters. Variants without targets, and untracked ones, are managed in Settings.</s-text>
          </s-section>
        ) : (
          <s-section>
            <s-stack gap="base">
              <InventoryTable groups={limitGroups(groups, limit)} locations={visibleLocations} alerts={alerts} roomForWeekly {...(predictSales.weekly ? { weeklySales: predictSales.weekly } : {})} {...(predictSales.byLocation ? { weeklyByLocation: predictSales.byLocation } : {})} />
              {rowCount > limit && (
                <div>
                  <s-button onClick={() => setLimit((n) => n + ROW_PAGE)}>{`Show more (${rowCount - limit} left)`}</s-button>
                </div>
              )}
            </s-stack>
          </s-section>
        )}
      </s-stack>

      <PredictSalesDialog open={predictSales.loading} onDismiss={NOOP} />
      {alerts && (
      <SuggestedTransfersModal
        open={transfersOpen}
        plan={plan}
        locations={report.locations}
        variants={variants}
        hasSources={report.sourceIds.length > 0}
        {...(predictiveOn ? { restockDay: WEEKDAYS[report.predictive.restockDay] ?? "the restock day" } : {})}
        forecastLoading={forecastStatus === "loading"}
        {...(forecastNote ? { forecastNote } : {})}
        shopHandle={shopHandle}
        onClose={() => setTransfersOpen(false)}
        onCreate={createTransfers}
        onCreated={created}
      />
      )}
    </s-page>
  );
}
