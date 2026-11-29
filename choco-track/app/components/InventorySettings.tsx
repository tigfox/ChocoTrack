import type { PackSizes } from "../domain/packSizes";
import type { PredictiveSettings } from "../domain/predictive";
import type { Collection, Location } from "../domain/types";
import type { VariantLabel } from "../shopify/variantLabels";
import type { LevelMap } from "../domain/tracking";
import type { ReportProduct } from "../shopify/trackedCatalog";
import { TrackedProductsCard } from "./TrackedProductsCard";
import type { SimulationSettings } from "../domain/simulation";
import { SimulationCard } from "./SimulationCard";
import { PackSizeCard } from "./PackSizeCard";
import { PredictiveCard } from "./PredictiveCard";
import { SetupSettingsCard } from "./SetupSettingsCard";
import { SourceLocationsCard } from "./SourceLocationsCard";

export interface TrackedProps {
  readonly products: readonly ReportProduct[];
  readonly levels: LevelMap;
  readonly error?: string;
}

interface Props {
  readonly locations: readonly Location[];
  readonly collections: readonly Collection[];
  readonly sourceIds: readonly string[];
  readonly packSizes: PackSizes;
  readonly predictive: PredictiveSettings;
  readonly tracked: TrackedProps;
  /** Present only where the server allows simulated sales (the dev app); then the card is shown. */
  readonly simulation?: SimulationSettings;
  readonly labels: Readonly<Record<string, VariantLabel>>;
  /** Changes when the settings were reset, so each card starts again from the cleared values. */
  readonly version: number;
  readonly onReset: () => Promise<void> | void;
}

/** Everything that shapes the Inventory screen and its transfers, in one place on the Settings page. */
export function InventorySettings({ locations, collections, sourceIds, packSizes, predictive, labels, tracked, simulation, version, onReset }: Props) {
  return (
    <s-stack gap="base">
      <s-heading>Inventory</s-heading>
      <TrackedProductsCard
        key={`tracked-${version}`}
        locations={locations}
        collections={collections}
        products={tracked.products}
        levels={tracked.levels}
        {...(tracked.error ? { error: tracked.error } : {})}
      />
      <SourceLocationsCard key={`sources-${version}`} locations={locations} sourceIds={sourceIds} />
      <PackSizeCard key={`packs-${version}`} packSizes={packSizes} labels={labels} collections={collections} />
      <PredictiveCard key={`predictive-${version}`} locations={locations} sourceIds={sourceIds} predictive={predictive} />
      {simulation && <SimulationCard key={`simulation-${version}`} products={tracked.products.map((p) => ({ id: p.id, title: p.title }))} simulation={simulation} />}
      <SetupSettingsCard onReset={onReset} />
    </s-stack>
  );
}
