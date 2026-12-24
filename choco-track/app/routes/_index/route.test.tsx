import { renderToStaticMarkup } from "react-dom/server";
import Index, { loader } from "./route";

const call = (url: string) => loader({ request: new Request(url), params: {}, context: {} } as never);

describe("public index page", () => {
  it("shows one link, to the documentation, and no other text", () => {
    const markup = renderToStaticMarkup(<Index />);
    expect(markup.replace(/<[^>]*>/g, "").trim()).toBe("Documentation");
    expect(markup.match(/<a\b[^>]*>/g)).toEqual(['<a href="/docs" class="' + /class="([^"]+)"/.exec(markup.match(/<a\b[^>]*>/)?.[0] ?? "")?.[1] + '">']);
  });

  it("has no form, input or button to interact with", () => {
    expect(renderToStaticMarkup(<Index />)).not.toMatch(/<(form|input|button|h1|p|ul)\b/);
  });

  it("still forwards Shopify's ?shop= visits into the app", async () => {
    const thrown = await call("https://x.test/?shop=a.myshopify.com").catch((r: Response) => r);
    expect((thrown as Response).status).toBe(302);
    expect((thrown as Response).headers.get("location")).toBe("/app?shop=a.myshopify.com");
  });

  it("returns nothing for a plain visit", async () => {
    expect(await call("https://x.test/")).toBeNull();
  });
});
