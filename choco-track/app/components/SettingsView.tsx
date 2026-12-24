import { useState } from "react";
import type { Workspace } from "../shopify/workspace";
import type { PackSizes } from "../domain/packSizes";
import type { VariantLabel } from "../shopify/variantLabels";
import type { PredictiveSettings } from "../domain/predictive";
import type { SimulationSettings } from "../domain/simulation";
import { InventorySettings } from "./InventorySettings";

interface Props {
  readonly workspace: Workspace;
  readonly sourceIds: readonly string[];
  readonly packSizes: PackSizes;
  readonly predictive: PredictiveSettings;
  /** Set only where simulated sales are available (the dev app). */
  readonly simulation?: SimulationSettings;
  readonly labels: Readonly<Record<string, VariantLabel>>;
  /** Reloads the saved settings after a reset (the route supplies it). */
  readonly onSettingsReset?: () => Promise<void> | void;
}

export function SettingsView({ workspace, sourceIds, packSizes, predictive, labels, simulation, onSettingsReset }: Props) {
  // The source and pack size cards keep their own edits, so they start again from the cleared settings after a reset.
  const [settingsVersion, setSettingsVersion] = useState(0);
  const settingsReset = async () => {
    await onSettingsReset?.();
    setSettingsVersion((v) => v + 1);
  };
  return (
    <s-page heading="ChocoTrack Settings" inlineSize="base">
      <s-stack gap="base">
        <InventorySettings
          key={`inventory-${settingsVersion}`}
          locations={workspace.locations}
          collections={workspace.collections}
          sourceIds={sourceIds}
          packSizes={packSizes}
          predictive={predictive}
          {...(simulation ? { simulation } : {})}
          labels={labels}
          onReset={settingsReset}
        />
      </s-stack>
    </s-page>
  );
}
