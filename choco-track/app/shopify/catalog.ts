import { humanizeFlavor, isFlavorSlug } from '../lib/flavorName';
import type { Collection, StockMap, Variant } from '../domain/types';
import type { GraphqlClient } from './client';

/** Optional variant metafield: the name to show for a flavor (set by the importer; staff can edit it in Shopify). */
export const DISPLAY_NAME_METAFIELD = { namespace: 'choco_track', key: 'display_name' } as const;

/** A domain Variant plus the id Shopify needs for inventory calls. */
export interface CatalogVariant extends Variant {
  readonly inventoryItemId: string;
}

/** Stock rides along with every variant read, so no second round trip is needed. */
const INVENTORY_ITEM = `inventoryItem {
    id
    inventoryLevels(first: 50) { nodes { location { id } quantities(names: ["available"]) { quantity } } }
  }`;

const VARIANT_FIELDS = `
  id
  title
  sku
  barcode
  image { url }
  displayName: metafield(namespace: "${DISPLAY_NAME_METAFIELD.namespace}", key: "${DISPLAY_NAME_METAFIELD.key}") { value }
  ${INVENTORY_ITEM}
  product {
    title
    featuredMedia { preview { image { url } } }
    collections(first: 25) { nodes { id } }
  }
`;

const SEARCH_QUERY = `#graphql
  query SearchVariants($query: String, $first: Int!) {
    productVariants(first: $first, query: $query) { nodes { ${VARIANT_FIELDS} } }
  }
`;

const COLLECTIONS_QUERY = `#graphql
  query Collections { collections(first: 100) { nodes { id title } } }
`;

export interface VariantNode {
  readonly id: string;
  readonly title: string;
  readonly sku: string | null;
  readonly barcode: string | null;
  readonly image: { readonly url: string } | null;
  readonly displayName?: { readonly value: string } | null;
  readonly inventoryItem: {
    readonly id: string;
    /** Absent when the node was fetched without stock (for example right after creating a product). */
    readonly inventoryLevels?: {
      readonly nodes: ReadonlyArray<{
        readonly location: { readonly id: string };
        readonly quantities: ReadonlyArray<{ readonly quantity: number }>;
      }>;
    };
  };
  readonly product: {
    readonly title: string;
    readonly featuredMedia: { readonly preview: { readonly image: { readonly url: string } | null } | null } | null;
    readonly collections: { readonly nodes: ReadonlyArray<{ readonly id: string }> };
  };
}

/** Variants plus their available quantity per location (a missing location means "not stocked there"). */
export interface CatalogResult {
  readonly variants: readonly CatalogVariant[];
  readonly stock: StockMap;
}

const nodeStock = (node: VariantNode): StockMap => {
  const levels = node.inventoryItem.inventoryLevels?.nodes;
  return levels
    ? { [node.id]: Object.fromEntries(levels.map((l) => [l.location.id, l.quantities[0]?.quantity ?? 0])) }
    : {};
};

const toResult = (nodes: readonly VariantNode[]): CatalogResult => ({
  variants: nodes.map(toCatalogVariant),
  stock: Object.assign({}, ...nodes.map(nodeStock)) as StockMap,
});

const DEFAULT_VARIANT_TITLE = 'Default Title';

/** Category products are titled "Mini Bars - Rare"; their variants are the flavors. */
const CATEGORY_PRODUCT_PREFIX = /^Mini Bars - /i;

/** The category product's title without the shared prefix ("Mini Bars - Rare" becomes "Rare"). */
const groupLabel = (productTitle: string): string => productTitle.replace(CATEGORY_PRODUCT_PREFIX, '');

/** What the variant is called on screen: the display name, else a humanized flavor of a category product, else "Product - Variant". */
export const variantNames = (v: {
  readonly title: string;
  readonly displayName?: { readonly value: string } | null;
  readonly product: { readonly title: string };
}): { readonly title: string; readonly group?: string } => {
  const isDefault = v.title === DEFAULT_VARIANT_TITLE;
  // A flavor: the display name, else (for a category product only) the humanized slug. Anything else keeps "Product - Variant",
  // so a variant named "12" or "6-pack" on an ordinary product is not renamed.
  const isCategoryFlavor = !isDefault && CATEGORY_PRODUCT_PREFIX.test(v.product.title) && isFlavorSlug(v.title);
  const flavor = v.displayName?.value || (isCategoryFlavor ? humanizeFlavor(v.title) : undefined);
  return {
    title: flavor ?? (isDefault ? v.product.title : `${v.product.title} - ${v.title}`),
    ...(flavor && !isDefault ? { group: groupLabel(v.product.title) } : {}),
  };
};

export const toCatalogVariant = (node: VariantNode): CatalogVariant => {
  const imageUrl = node.image?.url ?? node.product.featuredMedia?.preview?.image?.url;
  return {
    id: node.id,
    inventoryItemId: node.inventoryItem.id,
    ...variantNames(node),
    sku: node.sku ?? '',
    barcode: node.barcode ?? '',
    collectionIds: node.product.collections.nodes.map((c) => c.id),
    ...(imageUrl ? { imageUrl } : {}),
  };
};

/** Shopify search syntax treats these as operators; users type names, SKUs and scanned barcodes. */
const OPERATORS = /^(and|or|not)$/i;

export const sanitize = (text: string): string =>
  text
    .replace(/[^\p{L}\p{N}\s%.\-_]/gu, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/^-+/, ''))
    .filter((token) => token !== '' && !OPERATORS.test(token))
    .join(' ');

export const numericId = (gid: string): string => gid.slice(gid.lastIndexOf('/') + 1);

/** Free text matches title, SKU prefix and exact barcode; `collection:` narrows to a collection. */
export const buildSearchQuery = (text: string, collectionId?: string): string | null => {
  const parts = [
    ...(collectionId ? [`collection:${numericId(collectionId)}`] : []),
    ...(sanitize(text) ? [sanitize(text)] : []),
  ];
  return parts.length > 0 ? parts.join(' AND ') : null;
};

export interface SearchOptions {
  readonly text?: string;
  readonly collectionId?: string;
  readonly first?: number;
}

export const searchVariants = async (
  client: GraphqlClient,
  { text = '', collectionId, first = 50 }: SearchOptions = {},
): Promise<CatalogResult> => {
  const data = await client<{ productVariants: { nodes: readonly VariantNode[] } }>(SEARCH_QUERY, {
    query: buildSearchQuery(text, collectionId),
    first,
  });
  return toResult(data.productVariants.nodes);
};

export const listCollections = async (client: GraphqlClient): Promise<readonly Collection[]> => {
  const data = await client<{ collections: { nodes: ReadonlyArray<{ id: string; title: string }> } }>(COLLECTIONS_QUERY);
  return data.collections.nodes.map(({ id, title }) => ({ id, title }));
};
