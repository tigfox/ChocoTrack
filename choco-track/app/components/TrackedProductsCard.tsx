import { useMemo, useState } from "react";
import type { Targets } from "../domain/targets";
import type { LevelMap } from "../domain/tracking";
import type { Collection, Location } from "../domain/types";
import type { InventoryResponse } from "../lib/handleInventory";
import { postInventory } from "../lib/postInventory";
import { buildReportGroups, limitGroups } from "../lib/reportRows";
import { mergeLevels, removeProduct, upsertProduct, withVariantTargets, withVariantUntracked } from "../lib/reportState";
import type { ReportProduct, ReportVariant } from "../shopify/trackedCatalog";
import { fieldValue } from "../wc";
import { AddProductsModal } from "./AddProductsModal";
import { CollapsibleSection } from "./CollapsibleSection";
import { InventoryTable } from "./InventoryTable";

const ROW_PAGE = 50;

interface Props {
  readonly locations: readonly Location[];
  readonly collections: readonly Collection[];
  readonly products: readonly ReportProduct[];
  readonly levels: LevelMap;
  /** Set when the tracked products could not be read; the card then offers nothing to edit. */
  readonly error?: string;
}

/**
 * Where the products on the Inventory report are chosen and their targets set: add products, a minimum and maximum
 * per location, and the Untracked switch. Each row saves on its own. The Inventory page only shows the result.
 */
export function TrackedProductsCard({ locations, collections, products: initial, levels: initialLevels, error }: Props) {
  const [products, setProducts] = useState(initial);
  const [levels, setLevels] = useState(initialLevels);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(ROW_PAGE);
  const [addOpen, setAddOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "critical"; text: string } | undefined>();
  const trackedIds = useMemo(() => new Set(products.map((p) => p.id)), [products]);
  const { groups, rowCount, hiddenUntargeted } = buildReportGroups({
    products,
    levels,
    pending: {},
    locationIds: locations.map((l) => l.id),
    filters: { search, lowOnly: false, showUntargeted: true, showUntracked: true },
  });

  const saveTargets = async (variant: ReportVariant, targets: Targets): Promise<InventoryResponse> => {
    const result = await postInventory({ intent: "saveTargets", variantId: variant.id, digest: variant.digest, targets });
    if (result.ok) {
      setProducts((prev) => withVariantTargets(prev, variant.id, targets, result.digest ?? null));
      setNotice({ tone: "success", text: `Saved targets for ${variant.productTitle}${variant.title === "Default Title" ? "" : ` - ${variant.title}`}.` });
    }
    return result;
  };

  const setUntracked = async (variant: ReportVariant, untracked: boolean): Promise<InventoryResponse> => {
    const result = await postInventory({ intent: "setVariantUntracked", variantId: variant.id, untracked });
    if (result.ok) setProducts((prev) => withVariantUntracked(prev, variant.id, untracked));
    return result;
  };

  const flag = async (productId: string, tracked: boolean): Promise<InventoryResponse> => {
    const result = await postInventory({ intent: "setFlag", productId, tracked });
    if (!result.ok) return result;
    if (tracked && result.product) {
      const product = result.product;
      setProducts((prev) => upsertProduct(prev, product));
      setLevels((prev) => mergeLevels(prev, result.levels ?? {}));
    } else {
      setProducts((prev) => removeProduct(prev, productId));
    }
    return result;
  };

  return (
    <CollapsibleSection heading="Tracked products" defaultOpen={products.length === 0}>
      <s-stack gap="base">
        <s-paragraph color="subdued">
          Choose the products the Inventory page watches and say how low is too low at each location. Each row saves on its own. Switching a variant to
          Untracked hides it from the Inventory page, alerts and transfers; its targets are kept.
        </s-paragraph>
        {error && <s-banner tone="critical" heading="Couldn't load the tracked products">{error}</s-banner>}
        {notice && <s-banner tone={notice.tone} dismissible>{notice.text}</s-banner>}
        <s-stack direction="inline" gap="small-200">
          <s-button variant="primary" disabled={Boolean(error)} onClick={() => setAddOpen(true)}>Add products</s-button>
        </s-stack>
        {!error && products.length === 0 && <s-text color="subdued">Nothing is tracked yet. Add the products to watch, then set a minimum and maximum for each location.</s-text>}
        {products.length > 0 && (
          <>
            <s-search-field label="Search" value={search} placeholder="Product, variant or SKU" onInput={(e) => { setSearch(fieldValue(e)); setLimit(ROW_PAGE); }} />
            {hiddenUntargeted > 0 && <s-text color="subdued">{`${hiddenUntargeted} variant${hiddenUntargeted === 1 ? " has" : "s have"} no targets yet and will not show on the Inventory page.`}</s-text>}
            {rowCount === 0 ? (
              <s-text color="subdued">No variants match.</s-text>
            ) : (
              <>
                <InventoryTable groups={limitGroups(groups, limit)} locations={locations} alerts={false} onSave={saveTargets} onUntracked={setUntracked} />
                {rowCount > limit && (
                  <div>
                    <s-button onClick={() => setLimit((n) => n + ROW_PAGE)}>{`Show more (${rowCount - limit} left)`}</s-button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </s-stack>
      <AddProductsModal open={addOpen} collections={collections} trackedIds={trackedIds} onClose={() => setAddOpen(false)} onFlag={flag} />
    </CollapsibleSection>
  );
}
