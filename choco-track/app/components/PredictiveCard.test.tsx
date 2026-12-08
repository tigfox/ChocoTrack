import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PREDICTIVE } from "../domain/predictive";
import { PredictiveCard } from "./PredictiveCard";

const WH = { id: "gid://shopify/Location/1", name: "Warehouse" };
const MK = { id: "gid://shopify/Location/2", name: "Market Store" };
const CF = { id: "gid://shopify/Location/3", name: "Cafe" };

const render = (over: Partial<Parameters<typeof PredictiveCard>[0]> = {}) =>
  renderToStaticMarkup(<PredictiveCard locations={[WH, MK, CF]} sourceIds={[WH.id]} predictive={DEFAULT_PREDICTIVE} {...over} />);

describe("PredictiveCard", () => {
  it("offers a switch for each destination, not for sources", () => {
    const html = render();
    expect(html).toContain('label="Market Store"');
    expect(html).toContain('label="Cafe"');
    expect(html).not.toContain('label="Warehouse"');
  });
  it("shows the saved tunables and the saved locations", () => {
    const html = render({ predictive: { ...DEFAULT_PREDICTIVE, enabledLocationIds: [MK.id], restockDay: 2, lookbackWeeks: 6 } });
    expect(html).toContain('label="Lookback (weeks)"');
    expect(html).toContain('value="6"');
    expect(html).toMatch(/label="Restock day"[^>]*value="2"/);
    expect(html).toMatch(/label="Market Store"[^>]*checked/);
  });
  it("offers every weekday for the restock day, Friday by default, and no cover or cap setting", () => {
    const html = render();
    for (const day of ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]) expect(html).toContain(`>${day}</s-option>`);
    expect(html).toMatch(/label="Restock day"[^>]*value="5"/);
    expect(html).not.toContain("Cover");
    expect(html).not.toContain("Cap (");
  });
  it("has Save disabled until something changes", () => {
    expect(render()).toMatch(/<s-button[^>]*disabled[^>]*>Save Predictive Inventory/);
  });
  it("says when every location is a source", () => {
    expect(render({ sourceIds: [WH.id, MK.id, CF.id] })).toContain("Every location is a transfer source");
  });
});
