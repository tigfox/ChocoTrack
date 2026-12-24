import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PREDICTIVE } from "../domain/predictive";
import { DEFAULT_SIMULATION } from "../domain/simulation";
import { suggestTransfers } from "../domain/suggest";
import { buildReportGroups } from "../lib/reportRows";
import type { ReportProduct, ReportVariant } from "../shopify/trackedCatalog";
import { InventoryTable } from "./InventoryTable";
import { CreatedTransferLinks } from "./CreatedTransferLinks";
import { SettingsView } from "./SettingsView";
import { PackSizeCard } from "./PackSizeCard";
import { SourceLocationsCard } from "./SourceLocationsCard";
import { SuggestedTransfersModal } from "./SuggestedTransfersModal";

const W = "gid://shopify/Location/1";
const M = "gid://shopify/Location/2";
const locations = [{ id: W, name: "Warehouse" }, { id: M, name: "Market Store" }];

const variant = (id: string, title: string, targets: ReportVariant["targets"], productTitle = "Rum Caramel"): ReportVariant => ({
  id,
  productId: "p1",
  productTitle,
  title,
  sku: `SKU-${id}`,
  inventoryItemId: `i-${id}`,
  digest: null,
  targets,
});
const products: ReportProduct[] = [
  {
    id: "p1",
    title: "Rum Caramel",
    truncated: false,
    variants: [variant("mini", "Mini", { [W]: { min: 100, max: 300 }, [M]: { min: 10, max: 30 } }), variant("full", "Full", { [W]: { min: 10, max: 20 } })],
  },
  { id: "p2", title: "Haiti", truncated: false, variants: [variant("h", "Default Title", { [W]: { min: 5, max: 9 } }, "Haiti")] },
];
const levels = {
  mini: { [W]: { available: 450, incoming: 0 }, [M]: { available: 4, incoming: 0 } },
  full: { [W]: { available: 3, incoming: 20 } },
  h: { [W]: { available: 7, incoming: 0 } },
};
const groups = (pending = {}) =>
  buildReportGroups({ products, levels, pending, locationIds: [W, M], filters: { search: "", lowOnly: false, showUntargeted: false } }).groups;
const noop = () => Promise.resolve({ ok: true as const, message: "" });

describe("InventoryTable", () => {
  it("has a column per location and product rows down the left", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain(">Warehouse</th>");
    expect(html).toContain(">Market Store</th>");
    expect(html).toContain(">Product</th>");
    expect(html).toContain("Rum Caramel");
    expect(html).toContain("SKU-mini");
  });
  it("groups variants of one product under its name and shows single-variant products directly", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain('class="inv-group"');
    expect(html.match(/class="inv-group"/g)).toHaveLength(1); // Rum Caramel only; Haiti has one default variant
    expect(html).toContain(">Mini<");
    expect(html).toContain(">Full<");
    expect(html).toContain(">Haiti<");
  });
  it("shows count, target, status badges and what is on the way", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain("min 100 / max 300");
    expect(html).toContain("min 10 / max 30");
    expect(html).toContain('tone="critical">Low<'); // mini at the market: 4 < 10
    expect(html).toContain("Low, restock on the way"); // full at the warehouse: 3 + 20 incoming >= 10
    expect(html).toContain("+20 incoming");
    expect(html).toContain("Over max"); // mini at the warehouse: 450 > 300
  });
  it("shows no alert while setup is unfinished: no low or over badges, no red or blue marks, counts and targets stay", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts={false} />);
    expect(html).not.toContain("Low");
    expect(html).not.toContain("Over max");
    expect(html).not.toContain("inv-cell inv-low");
    expect(html).not.toContain("inv-cell inv-over");
    expect(html).toContain("min 10 / max 30");
    expect(html).toContain("+20 incoming");
  });
  it("shows alerts when they are on", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain("inv-cell inv-low");
  });
  it("shows drafts that are on the way", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups({ mini: { [M]: 8 } })} locations={locations} alerts />);
    expect(html).toContain("+8 in draft");
    expect(html).toContain("Low, restock on the way");
  });
  it("is editable only when given a save handler: min and max fields per location and a save button per row", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts onSave={noop} />);
    expect(html).toContain('label="Market Store minimum"');
    expect(html).toContain('label="Market Store maximum"');
    expect(html).toContain("Save</s-button>");
    expect(html).toContain("4 available");
  });
  it("is read-only without a save handler: no fields, no Save, no Untracked switch", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).not.toContain("<s-number-field");
    expect(html).not.toContain("Save</s-button>");
    expect(html).not.toContain('label="Untracked"');
    expect(html).toContain("min 10 / max 30");
  });
  it("only has columns for the locations it is given", () => {
    const only = buildReportGroups({ products, levels, pending: {}, locationIds: [W], filters: { search: "", lowOnly: false, showUntargeted: false } }).groups;
    const html = renderToStaticMarkup(<InventoryTable groups={only} locations={[locations[0] as (typeof locations)[number]]} alerts />);
    expect(html).toContain(">Warehouse</th>");
    expect(html).not.toContain("Market Store");
  });
});

describe("InventoryTable weekly sales line", () => {
  const ids = groups().flatMap((g) => g.rows.map((r) => r.variant.id));
  it("shows nothing under Total until Predict Sales has run", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).not.toContain('class="inv-weekly"');
    expect(html).toContain('<td class="inv-total">454</td>');
  });
  it("shows the weekly estimate under the total, with the count first", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts weeklySales={{ [ids[0] as string]: 12.4 }} />);
    expect(html).toContain("454<div");
    expect(html).toContain("≈12/wk");
  });
  it("shows a dash for a variant with no estimate and for one the read did not cover", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts weeklySales={{ [ids[0] as string]: undefined }} />);
    expect(html.match(/class="inv-weekly"/g)?.length).toBeGreaterThanOrEqual(ids.length);
    expect(html).toContain(">-</div>");
  });
  it("gives the dash a reason, and keeps the Settings table narrow unless there is room to be made", () => {
    const dash = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts weeklySales={{}} />);
    expect(dash).toContain('title="Not enough sales history for an estimate"');
    const plain = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts onSave={noop} />);
    expect(plain).toContain('class="inv-scroll"');
    expect(renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts roomForWeekly />)).toContain('class="inv-scroll inv-wide"');
  });
  it("explains the line in the header tooltip", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts weeklySales={{}} />);
    expect(html).toMatch(/title="[^"]*units sold a week/);
  });
  it("shows it in the editable table too", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts onSave={noop} weeklySales={{ [ids[0] as string]: 3 }} />);
    expect(html).toContain("≈3/wk");
  });
});

describe("InventoryTable weekly sales beside each location's count", () => {
  const weekly = { mini: 12.4, full: 3, h: undefined };
  const byLocation = { mini: { [W]: 9, [M]: 0.3 }, full: { [W]: 3 }, h: {} };
  const table = (props: Partial<Parameters<typeof InventoryTable>[0]> = {}) =>
    renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts weeklySales={weekly} weeklyByLocation={byLocation} {...props} />);
  const cell = (html: string, variant: string, location: string) => {
    const row = html.split("<tr").find((r) => r.includes(`SKU-${variant}<`)) ?? "";
    const names = [...html.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
    return row.split("<td").slice(2)[names.indexOf(location)] ?? "";
  };

  it("shows nothing in the cells until Predict Sales has run", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).not.toContain("<div class=\"inv-count-row\"");
    expect(html).not.toContain('class="inv-weekly"');
  });
  it("puts the figure to the right of the count, in the same line", () => {
    expect(cell(table(), "mini", "Warehouse")).toContain('<div class="inv-count-row"><s-text type="strong">450</s-text><span class="inv-weekly"');
    expect(cell(table(), "mini", "Warehouse")).toContain("≈9/wk</span>");
  });
  it("uses the same smaller, lighter style as the line under Total", () => {
    expect(cell(table(), "mini", "Warehouse")).toContain('class="inv-weekly"');
    expect(table()).toMatch(/\.inv-table \.inv-weekly \{[^}]*font-size: 11px[^}]*color: #6d7175/);
    expect(table()).toMatch(/\.inv-count-row \{[^}]*display: flex[^}]*align-items: baseline/);
  });
  it("shows <1/wk for a small figure and 0/wk for a location that sold nothing", () => {
    expect(cell(table(), "mini", "Market Store")).toContain("&lt;1/wk");
    expect(cell(table(), "full", "Warehouse")).toContain("≈3/wk");
    const none = table({ weeklySales: { mini: 4 }, weeklyByLocation: { mini: { [W]: 4 } } });
    expect(cell(none, "mini", "Market Store")).toContain("0/wk");
  });
  it("shows a dash, with the reason, for an item with too little history", () => {
    const html = cell(table(), "h", "Warehouse");
    expect(html).toContain('<span class="inv-weekly" title="Not enough sales history for an estimate">-</span>');
  });
  it("explains the figure in a tooltip", () => {
    expect(cell(table(), "mini", "Warehouse")).toContain('title="Average units sold a week at this location over the lookback (Predict Sales)"');
  });
  it("keeps the Low badge and the left mark next to the figure", () => {
    const html = cell(table(), "mini", "Market Store");
    expect(html).toContain('class="inv-cell inv-low"');
    expect(html).toContain("Low</s-badge>");
    expect(html).toContain("&lt;1/wk");
  });
  it("shows it in a cell with no target when the location is stocked or sold something, and not in an empty one", () => {
    const stocked = table({ weeklySales: { full: 3 }, weeklyByLocation: { full: { [M]: 2 } } });
    expect(cell(stocked, "full", "Market Store")).toContain("≈2/wk"); // sold here, no target
    const empty = cell(table(), "full", "Market Store"); // never stocked, never sold: nothing to say
    expect(empty).toContain("no target");
    expect(empty).not.toContain("inv-weekly");
  });
  it("shows only the Total line when the server sent no per-location figures", () => {
    const html = table({ weeklyByLocation: undefined });
    expect(html).toContain("≈12/wk");
    expect(html).not.toContain("<div class=\"inv-count-row\"");
  });
  it("leaves the editing cells alone", () => {
    const html = table({ onSave: noop });
    expect(html).not.toContain("<div class=\"inv-count-row\"");
    expect(html).toContain("≈12/wk"); // the Total line is still there
  });
  it("adds a sentence about it to the Total header tooltip", () => {
    expect(table()).toMatch(/title="[^"]*Each location shows its own average beside its count/);
  });
});

describe("InventoryTable total column", () => {
  it("puts a pinned Total column right after Product, counting every location", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html.indexOf(">Total</th>")).toBeGreaterThan(html.indexOf(">Product</th>"));
    expect(html.indexOf(">Total</th>")).toBeLessThan(html.indexOf(">Warehouse</th>"));
    expect(html).toContain('<td class="inv-total">454</td>'); // mini: 450 + 4
    expect(html).toContain('<td class="inv-total">3</td>');
  });
  it("makes the scrolling box a labelled, keyboard-focusable region", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Inventory by location"');
    expect(html).toContain('tabindex="0"');
  });
  it("keeps counting hidden locations", () => {
    const only = buildReportGroups({ products, levels, pending: {}, locationIds: [W], filters: { search: "", lowOnly: false, showUntargeted: false } }).groups;
    const html = renderToStaticMarkup(<InventoryTable groups={only} locations={[locations[0] as (typeof locations)[number]]} alerts />);
    expect(html).toContain('<td class="inv-total">454</td>');
  });
  it("spans group headings over Product, Total and every location", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts />);
    expect(html).toContain('<td colSpan="4"');
  });
  it("shows the total in the editable table too", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts onSave={noop} />);
    expect(html).toContain('<td class="inv-total">454</td>');
  });
});

describe("InventoryTable untracked switch", () => {
  const off = { ...products[0]!, variants: [{ ...products[0]!.variants[0]!, untracked: true }, products[0]!.variants[1]!] };
  const rows = (list: ReportProduct[], showUntracked: boolean) =>
    buildReportGroups({ products: list, levels, pending: {}, locationIds: [W, M], filters: { search: "", lowOnly: false, showUntargeted: false, showUntracked } }).groups;
  it("puts an Untracked checkbox on every variant row, checked for an untracked one", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={rows([off], true)} locations={locations} alerts onSave={noop} onUntracked={noop} />);
    expect(html.match(/label="Untracked"/g)).toHaveLength(2); // Mini (switched off, shown on request) and Full
    expect(html.match(/<s-checkbox[^>]*label="Untracked"[^>]*checked/g)).toHaveLength(1); // only Mini is checked
    expect(html).toContain("opacity");
  });
  it("leaves it unchecked for a tracked variant", () => {
    const html = renderToStaticMarkup(<InventoryTable groups={groups()} locations={locations} alerts onSave={noop} onUntracked={noop} />);
    expect(html).toContain('label="Untracked"');
    expect(html).not.toMatch(/<s-checkbox[^>]*label="Untracked"[^>]*checked/);
  });
});

describe("SuggestedTransfersModal", () => {
  const variants = products.flatMap((p) => p.variants);
  const plan = suggestTransfers({
    variants,
    levels: { mini: { [W]: { available: 450, incoming: 0 }, [M]: { available: 4, incoming: 0 } } },
    pending: {},
    sourceIds: [W],
    locationIds: [W, M],
  });
  const render = (over: Partial<Parameters<typeof SuggestedTransfersModal>[0]> = {}) =>
    renderToStaticMarkup(
      <SuggestedTransfersModal open={false} plan={plan} locations={locations} variants={variants} hasSources onClose={() => undefined} onCreate={noop} onCreated={() => undefined} {...over} />,
    );
  it("lists each route with its lines and a way to create the draft", () => {
    const html = render();
    expect(html).toContain('heading="Warehouse to Market Store"');
    expect(html).toContain("26 x Rum Caramel - Mini");
    expect(html).toContain("Create draft in Shopify");
    expect(html).toContain("Create all (1)");
    expect(html).toContain("Nothing moves until someone reviews the draft");
  });
  it("explains when nothing is needed or no sources are set", () => {
    expect(render({ plan: { transfers: [], shortfalls: [] } })).toContain("at or above its minimum");
    const noSources = render({ plan: { transfers: [], shortfalls: [] }, hasSources: false });
    expect(noSources).toContain("No source locations set");
    expect(noSources).not.toContain("at or above its minimum");
  });
  it("marks a line that was rounded up past the maximum to keep the minimum, with the reason in a tooltip", () => {
    const rounded = { transfers: [{ originId: W, destinationId: M, lines: [{ variantId: "mini", quantity: 100, overMax: true as const }] }], shortfalls: [] };
    const html = render({ plan: rounded });
    expect(html).toContain("100 x Rum Caramel - Mini");
    expect(html).toMatch(/<s-badge tone="info">Rounded up<\/s-badge>/);
    expect(html).toMatch(/<s-tooltip id="tip-[^"]+">Rounded up to a full box so Market Store stays at its minimum\.<\/s-tooltip>/);
    expect(render()).not.toContain("Rounded up");
  });
  const fridayPlan = (line: object) => ({ transfers: [{ originId: W, destinationId: M, lines: [{ variantId: "mini", quantity: 24, ...line }] }], shortfalls: [] });
  it("badges an item included only because it is expected to fall below its minimum, with the detail on hover", () => {
    const html = render({ plan: fridayPlan({ projected: true, expectedSales: 9 }), restockDay: "Friday" });
    expect(html).toMatch(/<s-text interestFor="(tip-[^"]+)"><s-badge tone="info">Low by Friday<\/s-badge><\/s-text><s-tooltip id="\1">Expected to be below the minimum by Friday: about 9 sold by then\.<\/s-tooltip>/);
    expect(html).not.toContain("(expected to be below");
    expect(render()).not.toContain("Low by");
  });
  it("counts the items the forecast added in one badge across the top", () => {
    const one = render({ plan: fridayPlan({ projected: true }), restockDay: "Friday" });
    expect(one).toContain("1 added by the Friday forecast");
    expect(one).toContain("1 item is included because it is expected to fall below the minimum by Friday.");
    const two = { transfers: [{ originId: W, destinationId: M, lines: [{ variantId: "mini", quantity: 24, projected: true as const }, { variantId: "full", quantity: 12, projected: true as const }] }], shortfalls: [] };
    expect(render({ plan: two, restockDay: "Friday" })).toContain("2 items are included because they are expected to fall below the minimum by Friday.");
    expect(render({ restockDay: "Friday" })).not.toContain("added by the");
  });
  it("badges a line that still leaves the item below its minimum on the restock day", () => {
    const html = render({ plan: fridayPlan({ shortByDeadline: true }), restockDay: "Thursday" });
    expect(html).toContain('<s-badge tone="warning">Short on Thursday</s-badge>');
    expect(html).toContain("Even with this transfer it is expected to be below the minimum on Thursday.");
  });
  it("badges the forecast note: simulated sales, or a limited forecast", () => {
    const sim = render({ forecastNote: "Simulated sales are on (dev app only): these quantities come from the rates." });
    expect(sim).toContain('<s-badge tone="warning">Simulated sales</s-badge>');
    expect(sim).toContain("Simulated sales are on (dev app only): these quantities come from the rates.</s-tooltip>");
    const limited = render({ forecastNote: "Predictive Inventory is on, but sales history could not be read." });
    expect(limited).toContain('<s-badge tone="warning">Forecast limited</s-badge>');
    expect(render()).not.toContain("Simulated sales");
    expect(render()).not.toContain("Forecast limited");
  });
  it("says which variants were left off because the destination does not stock them", () => {
    const plan = { transfers: [], shortfalls: [], notStocked: [{ variantId: "mini", destinationId: M }, { variantId: "full", destinationId: M }] };
    const html = render({ plan });
    expect(html).toContain('<s-badge tone="warning">2 not stocked at Market Store</s-badge>');
    expect(html).toContain("no stock record for them at Market Store: Rum Caramel - Mini, Rum Caramel - Full. Stock them there in Shopify first.");
    expect(render()).not.toContain("not stocked at");
  });
  it("shortens a long list of unstocked variants", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ variantId: `v${i}`, destinationId: M }));
    expect(render({ plan: { transfers: [], shortfalls: [], notStocked: many } })).toContain("and 3 more");
  });
  it("lists items held back at the ceiling, with the way forward in a tooltip", () => {
    const held = { transfers: [], shortfalls: [], heldBack: [{ variantId: "mini", destinationId: M, expectedSales: 40 }] };
    const html = render({ plan: held, restockDay: "Friday" });
    expect(html).toContain("Not sent: already at the most the shelf should hold");
    expect(html).toContain("Rum Caramel - Mini at Market Store");
    expect(html).toContain('<s-badge tone="warning">At the ceiling</s-badge>');
    expect(html).toContain("Consider a higher maximum or smaller packs.");
    expect(html).not.toContain("at or above its minimum");
    expect(render({ restockDay: "Friday" })).not.toContain("the most the shelf should hold");
  });
  it("shows the forecast is being read, and holds back creating drafts until it arrives", () => {
    const loading = render({ forecastLoading: true, restockDay: "Friday" });
    expect(loading).toContain("Reading recent sales to forecast what each location will sell by Friday");
    expect(loading).not.toContain("at or above its minimum");
    expect(loading).toMatch(/<s-button[^>]*disabled[^>]*>Create draft in Shopify/);
    expect(loading).toMatch(/<s-button[^>]*disabled[^>]*>Create all/);
    expect(render({ restockDay: "Friday" })).not.toContain("Reading recent sales");
    expect(render({ restockDay: "Friday" })).not.toMatch(/<s-button[^>]*disabled[^>]*>Create draft in Shopify/);
  });
  it("tells people quantities follow the pack sizes from Settings", () => {
    expect(render()).toContain("Quantities follow the pack sizes on the Settings page");
  });
  it("names shortfalls", () => {
    const html = render({ plan: { transfers: [], shortfalls: [{ variantId: "mini", destinationId: M, quantity: 12, stillLow: true }] } });
    expect(html).toContain("Rum Caramel - Mini at Market Store: 12 short of the maximum, still below the minimum");
  });
});

describe("SourceLocationsCard", () => {
  it("shows the ordered sources and the others to add", () => {
    const html = renderToStaticMarkup(<SourceLocationsCard locations={locations} sourceIds={[W]} />);
    expect(html).toContain("1. Warehouse");
    expect(html).toContain(">Market Store</s-button>"); // an "add" button
    expect(html).toContain("Save sources");
  });
  it("drops saved ids for locations that no longer exist", () => {
    const html = renderToStaticMarkup(<SourceLocationsCard locations={locations} sourceIds={["gid://shopify/Location/99", M]} />);
    expect(html).toContain("1. Market Store");
    expect(html).not.toContain("99");
  });
  it("says so when there are none", () => {
    expect(renderToStaticMarkup(<SourceLocationsCard locations={locations} sourceIds={[]} />)).toContain("No source locations yet.");
  });
});

describe("CreatedTransferLinks", () => {
  const created = [
    { id: "gid://shopify/InventoryTransfer/11", originId: W, destinationId: M, lines: [{ variantId: "mini", quantity: 100 }] },
    { id: "not-a-transfer-id", originId: M, destinationId: W, lines: [{ variantId: "mini", quantity: 5 }] },
  ];
  it("links each created draft to its page in the Shopify admin, opening in a new tab", () => {
    const html = renderToStaticMarkup(<CreatedTransferLinks created={created} locations={locations} shopHandle="choco-dev" />);
    expect(html).toContain('href="https://admin.shopify.com/store/choco-dev/transfers/11"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Open draft: Warehouse to Market Store");
  });
  it("shows a bad id as plain text with no link, and links to the Transfers list", () => {
    const html = renderToStaticMarkup(<CreatedTransferLinks created={created} locations={locations} shopHandle="choco-dev" />);
    expect(html).toContain("Market Store to Warehouse");
    expect(html.match(/transfers\/11/g)).toHaveLength(1);
    expect(html).toContain('href="https://admin.shopify.com/store/choco-dev/transfers"');
  });
  it("shows no links at all when the store is unknown, and nothing when none were created", () => {
    expect(renderToStaticMarkup(<CreatedTransferLinks created={created} locations={locations} shopHandle={undefined} />)).not.toContain("href=");
    expect(renderToStaticMarkup(<CreatedTransferLinks created={[]} locations={locations} shopHandle="choco-dev" />)).toBe("");
  });
});

describe("PackSizeCard", () => {
  const V1 = "gid://shopify/ProductVariant/1";
  const V2 = "gid://shopify/ProductVariant/2";
  const V3 = "gid://shopify/ProductVariant/3";
  const packSizes = { defaultSize: 1, groups: [{ size: 5, variantIds: [V1] }, { size: 100, variantIds: [V2, V3] }] };
  const labels = {
    [V1]: { title: "Rum Caramel - 60g Bar", sku: "BAR-RUM" },
    [V2]: { title: "Bolivia 72%", sku: "MIN-BOL-RAR", group: "Rare" },
  };
  const html = renderToStaticMarkup(<PackSizeCard packSizes={packSizes} labels={labels} collections={[]} />);
  it("is headed Pack Size, with the default and each group's size", () => {
    expect(html).toContain(">Pack Size</summary>");
    expect(html).not.toContain("Send in multiples of");
    expect(html).toContain('label="Default pack size"');
    expect(html).toContain('value="1"');
    expect(html).toContain('label="Pack size, group 1"');
    expect(html).toContain('value="5"');
    expect(html).toContain('label="Pack size, group 2"');
    expect(html).toContain('value="100"');
  });
  it("lists the variants in each group by name, with the category and SKU", () => {
    expect(html).toContain("Rum Caramel - 60g Bar");
    expect(html).toContain("BAR-RUM");
    expect(html).toContain("Bolivia 72%");
    expect(html).toContain("Rare - MIN-BOL-RAR");
    expect(html).toContain("1 variant<");
    expect(html).toContain("2 variants<");
  });
  it("says so when a listed variant no longer exists", () => {
    expect(html).toContain("A variant that was deleted");
  });
  it("offers adding products, adding a group and saving", () => {
    expect(html).toContain("Add products");
    expect(html).toContain("Add a pack size group");
    expect(html).toContain("Save pack sizes");
    expect(html).toContain("Remove group");
  });
  it("starts folded away, and explains the empty case", () => {
    expect(html).toContain("<details");
    expect(html).not.toContain(" open");
    const empty = renderToStaticMarkup(<PackSizeCard packSizes={{ defaultSize: 1, groups: [] }} labels={{}} collections={[]} />);
    expect(empty).toContain("No groups: every variant uses the default.");
    expect(renderToStaticMarkup(<SourceLocationsCard locations={locations} sourceIds={[]} />)).toMatch(/<details(?![^>]* open)/);
  });
});

describe("SettingsView", () => {
  const workspace = { locations, collections: [] };
  const html = renderToStaticMarkup(<SettingsView workspace={workspace} sourceIds={[]} packSizes={{ defaultSize: 1, groups: [] }} predictive={DEFAULT_PREDICTIVE} labels={{}} />);
  it("titles the page ChocoTrack Settings and has no sampler kit section", () => {
    expect(html).toContain('heading="ChocoTrack Settings"');
    expect(html).not.toContain("Sampler Kits");
    expect(html).not.toContain("Create a new kit");
    expect(html).not.toContain("Use an existing product as a kit");
  });
  it("puts tracked products, transfer sources, pack sizes, Predictive Inventory and the reset card together under one Inventory heading", () => {
    const at = (text: string) => html.indexOf(text);
    const order = ["<s-heading>Inventory</s-heading>", ">Tracked products</summary>", ">Transfer sources</summary>", ">Pack Size</summary>", ">Predictive Inventory</summary>", ">Setup guide and reset</summary>"].map(at);
    expect(order.every((n) => n > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("offers Simulate sales only when the server allows it", () => {
    expect(html).not.toContain("Simulate sales");
    const dev = renderToStaticMarkup(
      <SettingsView workspace={workspace} sourceIds={[]} packSizes={{ defaultSize: 1, groups: [] }} predictive={DEFAULT_PREDICTIVE} labels={{}} simulation={DEFAULT_SIMULATION} />,
    );
    expect(dev).toContain(">Simulate sales (dev app only)</summary>");
    expect(dev.indexOf(">Predictive Inventory</summary>")).toBeLessThan(dev.indexOf("Simulate sales (dev app only)"));
    expect(dev.indexOf("Simulate sales (dev app only)")).toBeLessThan(dev.indexOf(">Setup guide and reset</summary>"));
  });
});
