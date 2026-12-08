import { renderToStaticMarkup } from "react-dom/server";
import type { LevelMap } from "../domain/tracking";
import type { ReportProduct } from "../shopify/trackedCatalog";
import type { TrackedState } from "../hooks/useTrackedProducts";
import { TrackedProductsCard } from "./TrackedProductsCard";

const W = "gid://shopify/Location/1";
const M = "gid://shopify/Location/2";
const locations = [{ id: W, name: "Warehouse" }, { id: M, name: "Market Store" }];
const variant = (id: string, title: string, over: Partial<ReportProduct["variants"][number]> = {}) => ({
  id, productId: "p", productTitle: "Rum Caramel", title, sku: `SKU-${id}`, inventoryItemId: `i${id}`, digest: null, targets: { [M]: { min: 5, max: 20 } }, ...over,
});
const product = (variants: ReportProduct["variants"]): ReportProduct => ({ id: "p", title: "Rum Caramel", truncated: false, variants });
const levels = { a: { [M]: { available: 9, incoming: 0 } } };
const ready = (products: ReportProduct[], lv: LevelMap = levels): TrackedState => ({ status: "ready", products, levels: lv });
const render = (tracked: TrackedState = ready([product([variant("a", "Mini")])]), onOpen = () => undefined) =>
  renderToStaticMarkup(<TrackedProductsCard locations={locations} collections={[]} tracked={tracked} onOpen={onOpen} />);

describe("TrackedProductsCard", () => {
  it("is the Settings home for Add products, targets and the Untracked switch", () => {
    const html = render();
    expect(html).toContain(">Tracked products</summary>");
    expect(html).toContain(">Add products</s-button>");
    expect(html).toContain('label="Market Store minimum"');
    expect(html).toContain('label="Market Store maximum"');
    expect(html).toContain("Save</s-button>");
    expect(html).toContain('label="Untracked"');
    expect(html).toContain("9 available");
  });
  it("waits until it is opened: nothing is shown but a loading line, and no products or fields", () => {
    for (const state of [{ status: "idle" }, { status: "loading" }] as const) {
      const html = render(state);
      expect(html).toContain("Loading the tracked products");
      expect(html).not.toContain("Add products");
      expect(html).not.toContain("<s-number-field");
    }
  });
  it("is folded until someone opens it, which is what asks for the products", () => {
    expect(render()).not.toMatch(/<details[^>]* open/);
  });
  it("shows variants without targets and untracked variants, so they can be fixed or switched back on", () => {
    const html = render(ready([product([variant("a", "Mini"), variant("b", "Bare", { targets: {} }), variant("c", "Off", { untracked: true })])]));
    expect(html).toContain("Bare");
    expect(html).toContain("Off");
    expect(html).toContain("1 variant has no targets yet and will not show on the Inventory page.");
    expect(html.match(/label="Untracked"/g)).toHaveLength(3);
  });
  it("says what to do when nothing is tracked", () => {
    const html = render(ready([], {}));
    expect(html).toContain("Nothing is tracked yet");
    expect(html).toContain(">Add products</s-button>");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Product, variant or SKU");
  });
  it("says so when the products could not be read, and offers nothing to edit", () => {
    const html = render({ status: "error", message: "Shopify is busy." });
    expect(html).toContain("Couldn&#x27;t load the tracked products");
    expect(html).toContain("Shopify is busy.");
    expect(html).not.toContain("Add products");
    expect(html).not.toContain("Nothing is tracked yet");
  });
});
