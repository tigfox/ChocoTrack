import { renderToStaticMarkup } from "react-dom/server";
import type { ReportProduct } from "../shopify/trackedCatalog";
import { TrackedProductsCard } from "./TrackedProductsCard";

const W = "gid://shopify/Location/1";
const M = "gid://shopify/Location/2";
const locations = [{ id: W, name: "Warehouse" }, { id: M, name: "Market Store" }];
const variant = (id: string, title: string, over: Partial<ReportProduct["variants"][number]> = {}) => ({
  id, productId: "p", productTitle: "Rum Caramel", title, sku: `SKU-${id}`, inventoryItemId: `i${id}`, digest: null, targets: { [M]: { min: 5, max: 20 } }, ...over,
});
const product = (variants: ReportProduct["variants"]): ReportProduct => ({ id: "p", title: "Rum Caramel", truncated: false, variants });
const levels = { a: { [M]: { available: 9, incoming: 0 } } };
const render = (over: Partial<Parameters<typeof TrackedProductsCard>[0]> = {}) =>
  renderToStaticMarkup(<TrackedProductsCard locations={locations} collections={[]} products={[product([variant("a", "Mini")])]} levels={levels} {...over} />);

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
  it("shows variants without targets and untracked variants, so they can be fixed or switched back on", () => {
    const html = render({
      products: [product([variant("a", "Mini"), variant("b", "Bare", { targets: {} }), variant("c", "Off", { untracked: true })])],
    });
    expect(html).toContain("Bare");
    expect(html).toContain("Off");
    expect(html).toContain("1 variant has no targets yet and will not show on the Inventory page.");
    expect(html.match(/label="Untracked"/g)).toHaveLength(3);
  });
  it("opens with a hint when nothing is tracked", () => {
    const html = render({ products: [], levels: {} });
    expect(html).toMatch(/<details[^>]* open/);
    expect(html).toContain("Nothing is tracked yet");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Product, variant or SKU");
  });
  it("stays folded when products are tracked", () => {
    expect(render()).not.toMatch(/<details[^>]* open/);
  });
  it("says so and turns Add products off when the products could not be read", () => {
    const html = render({ products: [], levels: {}, error: "Shopify is busy." });
    expect(html).toContain("Couldn&#x27;t load the tracked products");
    expect(html).toContain("Shopify is busy.");
    expect(html).toMatch(/<s-button[^>]*disabled[^>]*>Add products/);
    expect(html).not.toContain("Nothing is tracked yet");
  });
});
