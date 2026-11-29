import { renderToStaticMarkup } from "react-dom/server";
import { Tip } from "./Tip";

describe("Tip", () => {
  it("is a colored badge whose text appears on hover", () => {
    const html = renderToStaticMarkup(<Tip id="a" tone="warning" text="More detail.">Short</Tip>);
    expect(html).toBe('<s-text interestFor="tip-a"><s-badge tone="warning">Short</s-badge></s-text><s-tooltip id="tip-a">More detail.</s-tooltip>');
  });
  it("makes any id safe to use, so ids made from Shopify ids still match", () => {
    const html = renderToStaticMarkup(<Tip id="gid://shopify/Location/1:x y" tone="info" text="t">b</Tip>);
    expect(html).toContain('interestFor="tip-gid---shopify-Location-1-x-y"');
    expect(html).toContain('id="tip-gid---shopify-Location-1-x-y"');
  });
});
