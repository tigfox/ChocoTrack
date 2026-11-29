import type { PackSizes } from "../domain/packSizes";
import type { PredictiveSettings } from "../domain/predictive";
import type { Collection, Location } from "../domain/types";
import type { VariantLabel } from "../shopify/variantLabels";
import { useTrackedProducts } from "../hooks/useTrackedProducts";
import { TrackedProductsCard } from "./TrackedProductsCard";
import type { SimulationSettings } from "../domain/simulation";
import { SimulationCard } from "./SimulationCard";
import { PackSizeCard } from "./PackSizeCard";
import { PredictiveCard } from "./PredictiveCard";
import { SetupSettingsCard } from "./SetupSettingsCard";
import { SourceLocationsCard } from "./SourceLocationsCard";

interface Props {
  readonly locations: readonly Location[];
  readonly collections: readonly Collection[];
  readonly sourceIds: readonly string[];
  readonly packSizes: PackSizes;
  readonly predictive: PredictiveSettings;
  /** Present only where the server allows simulated sales (the dev app); then the card is shown. */
  readonly simulation?: SimulationSettings;
  readonly labels: Readonly<Record<string, VariantLabel>>;
  readonly onReset: () => Promise<void> | void;
}

/** Everything that shapes the Inventory screen and its transfers, in one place on the Settings page. */
export function InventorySettings({ locations, collections, sourceIds, packSizes, predictive, labels, simulation, onReset }: Props) {
  // The tracked products are read once, the first time a card that needs them is opened. The parent remounts this after a reset.
  const { state: tracked, load } = useTrackedProducts();
  return (
    <s-stack gap="base">
      <s-heading>Inventory</s-heading>
      <TrackedProductsCard locations={locations} collections={collections} tracked={tracked} onOpen={load} />
      <SourceLocationsCard locations={locations} sourceIds={sourceIds} />
      <PackSizeCard packSizes={packSizes} labels={labels} collections={collections} />
      <PredictiveCard locations={locations} sourceIds={sourceIds} predictive={predictive} />
      {simulation && <SimulationCard tracked={tracked} onOpen={load} simulation={simulation} />}
      <SetupSettingsCard onReset={onReset} />
    </s-stack>
  );
}
