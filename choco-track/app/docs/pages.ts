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
    summary: "Initial setup steps for setting up inventory tracking",
  },
  {
    path: "/docs/pack-sizes",
    title: "Pack sizes",
    summary: "Choose how many units ship in a box",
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
