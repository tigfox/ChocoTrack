export interface Location {
  readonly id: string;
  readonly name: string;
}

export interface Collection {
  readonly id: string;
  readonly title: string;
}

export interface Variant {
  readonly id: string;
  readonly title: string;
  readonly sku: string;
  readonly barcode: string;
  readonly collectionIds: readonly string[];
  /** Variants of a category product (a flavor in "Mini Bars - Rare"): the category, shown under the name. */
  readonly group?: string;
  /** Product image (a Shopify image URL in the real app). */
  readonly imageUrl?: string;
}

/** variantId -> locationId -> available quantity. A missing location means "not stocked there". */
export type StockMap = Readonly<Record<string, Readonly<Record<string, number>>>>;
