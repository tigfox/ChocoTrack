import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { DOC_PAGES, DOCS_HOME } from "./pages";
import DocsIndex from "../routes/docs._index";
import DocsLayout from "../routes/docs";
import Predictive from "../routes/docs.predictive-inventory";
import PackSizes from "../routes/docs.pack-sizes";
import Setup from "../routes/docs.setup";
import Transfers from "../routes/docs.transfers";

const PUBLIC_DIR = join(__dirname, "..", "..", "public");
const ROUTES_DIR = join(__dirname, "..", "routes");

const html = (Page: ComponentType, path = "/docs"): string =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Page />
    </MemoryRouter>,
  );

const PAGE_COMPONENTS: Readonly<Record<string, ComponentType>> = {
  "/docs": DocsIndex,
  "/docs/setup": Setup,
  "/docs/pack-sizes": PackSizes,
  "/docs/transfers": Transfers,
  "/docs/predictive-inventory": Predictive,
};

const everyPage = Object.entries(PAGE_COMPONENTS).map(([path, Page]) => ({ path, markup: html(Page, path) }));
const allMarkup = everyPage.map((p) => p.markup).join("\n");

describe("documentation page list", () => {
  it("covers setup, pack sizes, transfers and Predictive Inventory, in reading order", () => {
    expect(DOC_PAGES.map((p) => p.path)).toEqual(["/docs/setup", "/docs/pack-sizes", "/docs/transfers", "/docs/predictive-inventory"]);
  });

  it("gives every page a distinct title and a summary", () => {
    expect(new Set(DOC_PAGES.map((p) => p.title)).size).toBe(DOC_PAGES.length);
    for (const page of DOC_PAGES) expect(page.summary.length).toBeGreaterThan(20);
  });

  it("has a route file for every page", () => {
    const files = readdirSync(ROUTES_DIR);
    for (const page of [{ path: DOCS_HOME }, ...DOC_PAGES]) {
      const name = `${page.path.slice(1).replace("/", ".")}${page.path === DOCS_HOME ? "._index" : ""}.tsx`;
      expect(files).toContain(name);
    }
  });
});

describe("every documentation page", () => {
  it.each(everyPage)("$path has exactly one h1", ({ markup }) => {
    expect(markup.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("only uses images that exist in public/ and describes each one", () => {
    const images = [...allMarkup.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images.length).toBeGreaterThan(0);
    for (const tag of images) {
      const src = /src="([^"]+)"/.exec(tag)?.[1] ?? "";
      expect(src.startsWith("/docs/images/")).toBe(true);
      expect(existsSync(join(PUBLIC_DIR, src))).toBe(true);
      expect(/alt="[^"]{10,}"/.test(tag)).toBe(true);
    }
  });

  it("only links to pages and anchors that exist", () => {
    const ids = new Set([...allMarkup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const known = new Set([DOCS_HOME, ...DOC_PAGES.map((p) => p.path)]);
    for (const m of allMarkup.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      const href = m[1] ?? "";
      if (/^(https:\/\/|mailto:)/.test(href)) continue;
      const [path, hash] = href.split("#");
      if (path) expect(known.has(path)).toBe(true);
      if (hash) expect(ids.has(hash)).toBe(true);
    }
  });

  it("does not mention features that were removed", () => {
    for (const word of [/assemble/i, /disassemble/i, /sampler/i, /\bkits?\b/i, /1,000 orders/i]) {
      expect(allMarkup).not.toMatch(word);
    }
  });

  it("uses no placeholder text", () => {
    expect(allMarkup).not.toMatch(/TODO|TBD|lorem|\(administrator\)/i);
  });
});

describe("documentation layout", () => {
  const layout = (path: string) => html(DocsLayout, path);

  it("links to every page and the documentation home", () => {
    const markup = layout("/docs");
    expect(markup).toContain('href="/docs"');
    for (const page of DOC_PAGES) {
      expect(markup).toContain(`href="${page.path}"`);
      expect(markup).toContain(page.title);
    }
  });

  it("marks the page being read in the navigation", () => {
    const markup = layout("/docs/pack-sizes");
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(/<a[^>]*aria-current="page"[^>]*>[^<]*Pack sizes/.test(markup)).toBe(true);
  });

  it("offers a skip link, a main landmark and a navigation landmark", () => {
    const markup = layout("/docs");
    expect(markup).toContain('href="#content"');
    expect(markup).toContain('<main id="content"');
    expect(markup).toContain("<nav");
  });
});

describe("the topics asked for", () => {
  const page = (path: string): string => everyPage.find((p) => p.path === path)?.markup ?? "";

  it("setup covers the guide, tracked products, targets, sources and turning on alerts", () => {
    const markup = page("/docs/setup");
    for (const text of ["Setup guide", "Tracked products", "Add products", "minimum", "maximum", "Untracked", "Transfer sources", "Turn on alerts"]) {
      expect(markup).toContain(text);
    }
  });

  it("pack sizes covers the default, groups, adding products and rounding", () => {
    const markup = page("/docs/pack-sizes");
    for (const text of ["Default pack size", "Add a pack size group", "Add all", "Save pack sizes", "Rounded up"]) {
      expect(markup).toContain(text);
    }
  });

  it("transfers covers suggesting, creating, opening and marking ready", () => {
    const markup = page("/docs/transfers");
    for (const text of ["Suggest transfers", "Create draft in Shopify", "Create all", "Open draft", "Mark as in transit", "Short on Friday", "Low by Friday"]) {
      expect(markup).toContain(text);
    }
  });

  it("Predictive Inventory covers the switches, the rule and Predict Sales", () => {
    const markup = page("/docs/predictive-inventory");
    for (const text of ["Restock day", "Lookback", "Safety factor", "Minimum history", "Predict Sales", "read_orders", "Forecast limited"]) {
      expect(markup).toContain(text);
    }
  });
  it("Predict Sales explains the figure beside each location's count", () => {
    const markup = page("/docs/predictive-inventory");
    expect(markup).toContain("to the right of the count");
    expect(markup).toContain("rounded on its own");
  });
});

describe("reviewer feedback (docs/docs_feedback)", () => {
  const page = (path: string): string => everyPage.find((p) => p.path === path)?.markup ?? "";
  const text = (markup: string): string => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/&rsquo;/g, "\u2019");

  it("overview: no 'marks it ready' sentence and no closing Settings note", () => {
    const overview = text(page("/docs"));
    expect(overview).not.toContain("Nothing is sent until");
    expect(overview).not.toContain("marks it ready");
    expect(overview).not.toContain("The Inventory page is for reading");
  });

  it("overview: new summaries for Setup and Pack sizes", () => {
    const overview = text(page("/docs"));
    expect(overview).toContain("Initial setup steps for setting up inventory tracking");
    expect(overview).toContain("Choose how many units ship in a box");
  });

  it("setup: step 2 tip gives the guidance on minimum and maximum levels", () => {
    expect(text(page("/docs/setup"))).toContain(
      "The minimum stock level should be greater than the number of sales you expect between restocks. The maximum level should be how many items you can fit without overstock.",
    );
  });

  it("transfers: no 'never sends anything itself' or 'Complete the setup first'", () => {
    const transfers = text(page("/docs/transfers"));
    expect(transfers).not.toContain("It never sends anything itself");
    expect(transfers).not.toContain("Complete the setup first");
  });

  it("Predictive Inventory: no Simulated sales note", () => {
    expect(text(page("/docs/predictive-inventory"))).not.toContain("Simulated sales");
  });
});

describe("overview introduction", () => {
  it("says ChocoTrack helps manage inventory across multiple locations", () => {
    const overview = html(DocsIndex, "/docs").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    expect(overview).toContain("ChocoTrack is a Shopify app that helps you manage inventory across multiple locations.");
    expect(overview).not.toContain("ChocoTrack is a Shopify app for inventory.");
  });
});

describe("setup page ending", () => {
  it("has no closing Checklist section", () => {
    const setup = html(Setup, "/docs/setup");
    expect(setup).not.toMatch(/<h2[^>]*>\s*Checklist/);
    expect(setup).not.toContain('id="checklist"');
  });
});

describe("overview help box", () => {
  const overview = html(DocsIndex, "/docs");

  it("ends with a help box that tells prospective users how to get in touch", () => {
    const text = overview.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    expect(text.endsWith("If you would like to use ChocoTrack to manage inventory in your Shopify store, please contact chocotrack@franson.nyc")).toBe(true);
  });

  it("makes the address a mailto link and puts the box after the page list", () => {
    expect(overview).toContain('<a href="mailto:chocotrack@franson.nyc">chocotrack@franson.nyc</a>');
    expect(overview.lastIndexOf("</ol>")).toBeLessThan(overview.indexOf("If you would like to use ChocoTrack"));
  });
});
