import { useCallback, useEffect, useState } from "react";
import { useSettingsAction } from "../hooks/useSettingsAction";
import type { Workspace } from "../shopify/workspace";
import { CreateKitModal } from "./CreateKitModal";
import { CollapsibleSection } from "./CollapsibleSection";
import { KitSettingsCard } from "./KitSettingsCard";
import { LinkKitModal } from "./LinkKitModal";
import type { PackSizes } from "../domain/packSizes";
import type { VariantLabel } from "../shopify/variantLabels";
import type { PredictiveSettings } from "../domain/predictive";
import type { SimulationSettings } from "../domain/simulation";
import { InventorySettings, type TrackedProps } from "./InventorySettings";

interface Props {
  readonly workspace: Workspace;
  readonly sourceIds: readonly string[];
  readonly packSizes: PackSizes;
  readonly predictive: PredictiveSettings;
  /** The tracked products and their stock, for the Tracked products card. */
  readonly tracked: TrackedProps;
  /** Set only where simulated sales are available (the dev app). */
  readonly simulation?: SimulationSettings;
  readonly labels: Readonly<Record<string, VariantLabel>>;
  /** Reloads the saved settings after a reset (the route supplies it). */
  readonly onSettingsReset?: () => Promise<void> | void;
}

export function KitSettingsView({ workspace, sourceIds, packSizes, predictive, labels, tracked, simulation, onSettingsReset }: Props) {
  // The source and pack size cards keep their own edits, so they start again from the cleared settings after a reset.
  const [settingsVersion, setSettingsVersion] = useState(0);
  const settingsReset = async () => {
    await onSettingsReset?.();
    setSettingsVersion((v) => v + 1);
  };
  const [creating, setCreating] = useState(false);
  const [linking, setLinking] = useState(false);
  const { busy, response, submit, reset } = useSettingsAction();
  const closeModal = useCallback(() => setCreating(false), []);
  const closeLink = useCallback(() => setLinking(false), []);

  useEffect(() => {
    if (response?.ok) {
      setCreating(false);
      setLinking(false);
    }
  }, [response]);

  return (
    <s-page heading="ChocoTrack Settings" inlineSize="base">
      <s-stack gap="base">
        {response?.ok && <s-banner tone="success">{response.message}</s-banner>}
        <CollapsibleSection heading="Sampler Kits" defaultOpen={workspace.kits.length === 0}>
          <s-stack gap="base">
            {workspace.kits.length === 0 && (
              <s-banner tone="warning" heading="No kits yet">
                Use a product the store already sells as a kit, or create a new one. A kit is an ordinary product with tracked inventory.
              </s-banner>
            )}
            {workspace.kits.map((kit) => (
              <KitSettingsCard key={kit.id} kit={kit} collections={workspace.collections} />
            ))}
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" onClick={() => {
                  reset();
                  setLinking(true);
                }}>
                Use an existing product as a kit
              </s-button>
              <s-button
                onClick={() => {
                  reset();
                  setCreating(true);
                }}
              >
                Create a new kit
              </s-button>
            </s-stack>
          </s-stack>
        </CollapsibleSection>
        <InventorySettings
          locations={workspace.locations}
          collections={workspace.collections}
          sourceIds={sourceIds}
          packSizes={packSizes}
          predictive={predictive}
          tracked={tracked}
          {...(simulation ? { simulation } : {})}
          labels={labels}
          version={settingsVersion}
          onReset={settingsReset}
        />
        <LinkKitModal
          open={linking}
          existing={workspace.kits}
          collections={workspace.collections}
          busy={busy}
          error={response && !response.ok ? response.message : undefined}
          onClose={closeLink}
          onLink={(link) => void submit({ intent: "link", ...link })}
        />
        <CreateKitModal
          open={creating}
          existing={workspace.kits}
          collections={workspace.collections}
          busy={busy}
          error={response && !response.ok ? response.message : undefined}
          onClose={closeModal}
          onCreate={(kit) => void submit({ intent: "create", ...kit })}
        />
      </s-stack>
    </s-page>
  );
}
