import { renderToStaticMarkup } from "react-dom/server";
import { PredictSalesBanner, PredictSalesDialog } from "./PredictSalesDialog";

describe("PredictSalesDialog", () => {
  const html = renderToStaticMarkup(<PredictSalesDialog open onDismiss={() => undefined} />);
  it("is a working dialog that says what it is doing", () => {
    expect(html).toContain('heading="Predict Sales"');
    expect(html).toContain("<s-spinner");
    expect(html).toMatch(/Reading recent orders/);
  });
  it("has no buttons: it closes itself when the read ends", () => {
    expect(html).not.toContain("<s-button");
  });
});

describe("PredictSalesBanner", () => {
  it("shows nothing without a note", () => {
    expect(renderToStaticMarkup(<PredictSalesBanner note={undefined} failed={false} />)).toBe("");
  });
  it("warns when sales could not be read", () => {
    const html = renderToStaticMarkup(<PredictSalesBanner note="Weekly sales could not be read. Permission." failed />);
    expect(html).toContain('tone="warning"');
    expect(html).toContain("could not be read");
    expect(html).toContain("dismissible");
  });
  it("informs, not warns, for a note on numbers that did arrive", () => {
    const html = renderToStaticMarkup(<PredictSalesBanner note="Simulated sales are on." failed={false} />);
    expect(html).toContain('tone="info"');
  });
});
