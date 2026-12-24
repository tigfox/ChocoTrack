const VARIANT_GID = /^gid:\/\/shopify\/ProductVariant\/\d+$/;

const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;
const LOCATION_GID = /^gid:\/\/shopify\/Location\/\d+$/;

export const isProductGid = (v: unknown): v is string => typeof v === 'string' && PRODUCT_GID.test(v);
export const isLocationGid = (v: unknown): v is string => typeof v === 'string' && LOCATION_GID.test(v);
export const isVariantGid = (v: unknown): v is string => typeof v === 'string' && VARIANT_GID.test(v);
