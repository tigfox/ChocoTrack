import type { PackSizes } from "../domain/packSizes";
import type { PredictiveSettings } from "../domain/predictive";
import type { Collection, Location } from "../domain/types";
import type { VariantLabel } from "../shopify/variantLabels";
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
  readonly labels: Readonly<Record<string, VariantLabel>>;
  /** Changes when the settings were reset, so each card starts again from the cleared values. */
  readonly version: number;
  readonly onReset: () => Promise<void> | void;
}

/** Everything that shapes the Inventory screen and its transfers, in one place on the Settings page. */
export function InventorySettings({ locations, collections, sourceIds, packSizes, predictive, labels, version, onReset }: Props) {
  return (
    <s-stack gap="base">
      <s-heading>Inventory</s-heading>
      <SourceLocationsCard key={`sources-${version}`} locations={locations} sourceIds={sourceIds} />
      <PackSizeCard key={`packs-${version}`} packSizes={packSizes} labels={labels} collections={collections} />
      <PredictiveCard key={`predictive-${version}`} locations={locations} sourceIds={sourceIds} predictive={predictive} />
      <SetupSettingsCard onReset={onReset} />
    </s-stack>
  );
}
