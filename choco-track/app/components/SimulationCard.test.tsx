import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_SIMULATION } from "../domain/simulation";
import type { TrackedState } from "../hooks/useTrackedProducts";
import { SimulationCard } from "./SimulationCard";

const P1 = "gid://shopify/Product/1";
const P2 = "gid://shopify/Product/2";
const product = (id: string, title: string) => ({ id, title, truncated: false, variants: [] });
const ready = (...p: ReturnType<typeof product>[]): TrackedState => ({ status: "ready", products: p, levels: {} });
const both = ready(product(P1, "Rum Caramel"), product(P2, "Haiti"));
const render = (over: Partial<Parameters<typeof SimulationCard>[0]> = {}) =>
  renderToStaticMarkup(<SimulationCard tracked={both} onOpen={() => undefined} simulation={DEFAULT_SIMULATION} {...over} />);

describe("SimulationCard", () => {
  it("says it is not real sales and dev only", () => {
    const html = render();
    expect(html).toContain("Simulate sales (dev app only)");
    expect(html).toContain("Not real sales");
    expect(html).toContain("never appears in the production app");
  });
  it("has a switch, a default rate and one rate choice per tracked product", () => {
    const html = render();
    expect(html).toContain('label="Simulate sales"');
    expect(html).toContain('label="Rate for products without their own"');
    expect(html).toContain('label="Rum Caramel"');
    expect(html).toContain('label="Haiti"');
    for (const label of ["0% (no sales)", "15% of the maximum a week", "50% of the maximum a week", "90% of the maximum a week", "Default (15%)"]) expect(html).toContain(label);
  });
  it("shows the saved switch, default and product rates", () => {
    const html = render({ simulation: { enabled: true, defaultRate: 50, rates: { [P2]: 90 } } });
    expect(html).toMatch(/<s-checkbox[^>]*label="Simulate sales"[^>]*checked/);
    expect(html).toMatch(/label="Rate for products without their own" value="50"/);
    expect(html).toMatch(/label="Haiti" value="90"/);
    expect(html).toMatch(/label="Rum Caramel" value=""/);
    expect(html).toContain("Default (50%)");
  });
  it("has Save disabled until something changes", () => {
    expect(render()).toMatch(/<s-button[^>]*disabled[^>]*>Save simulation/);
  });
  it("explains that the result depends on the weekday and the one-pack limit", () => {
    const html = render();
    expect(html).toContain("depends on the weekday you test on");
    expect(html).toContain("more than one pack above the maximum");
    expect(html).not.toContain("cover weeks");
  });
  it("says so when nothing is tracked", () => {
    expect(render({ tracked: ready() })).toContain("No tracked products yet");
  });
  it("waits for the products: a loading line and no product rates, but the default can still be set", () => {
    for (const tracked of [{ status: "idle" }, { status: "loading" }] as const) {
      const html = render({ tracked });
      expect(html).toContain("Loading the tracked products");
      expect(html).not.toContain('label="Rum Caramel"');
      expect(html).toContain('label="Rate for products without their own"');
    }
  });
  it("says so when the products could not be read", () => {
    expect(render({ tracked: { status: "error", message: "Shopify is busy." } })).toContain("could not be loaded, so only the default rate can be set. Shopify is busy.");
  });
});
