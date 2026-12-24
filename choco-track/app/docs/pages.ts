export const DOCS_HOME = "/docs";

export interface DocPage {
  readonly path: string;
  readonly title: string;
  readonly summary: string;
}

/** The documentation pages, in reading order. The navigation, the contents page and the tests all read this list. */
export const DOC_PAGES: readonly DocPage[] = [
  {
    path: "/docs/setup",
    title: "Setup",
    summary: "Choose the products to watch, set a minimum and maximum for each location, pick the locations that supply stock, and turn on alerts.",
  },
  {
    path: "/docs/pack-sizes",
    title: "Pack sizes",
    summary: "Tell ChocoTrack how many units ship in a box, so every suggested transfer is a whole number of boxes.",
  },
  {
    path: "/docs/transfers",
    title: "Creating transfers",
    summary: "Read the Inventory page, review suggested transfers, create draft transfers in Shopify and send them.",
  },
  {
    path: "/docs/predictive-inventory",
    title: "Predictive Inventory",
    summary: "Include items that are expected to run short by restock day, using recent sales, and see average weekly sales with Predict Sales.",
  },
];
