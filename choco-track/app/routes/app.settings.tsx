import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { KitSettingsView } from "../components/KitSettingsView";
import { fromAdmin } from "../shopify/client";
import { DEFAULT_PACK_SIZES } from "../domain/packSizes";
import { DEFAULT_PREDICTIVE } from "../domain/predictive";
import { DEFAULT_SIMULATION } from "../domain/simulation";
import { simulationAvailable } from "../lib/simulationAvailable";
import { logError } from "../lib/logError";
import { friendlyMessage } from "../shopify/errors";
import { findFlaggedProductIds, loadLevels, loadProducts, loadTransferSettings, type ReportProduct, type TransferSettings } from "../shopify/trackedCatalog";
import type { LevelMap } from "../domain/tracking";
import { loadVariantLabels } from "../shopify/variantLabels";
import { loadWorkspace } from "../shopify/workspace";
import { authenticate } from "../shopify.server";

interface TrackedRead {
  readonly products: readonly ReportProduct[];
  readonly levels: LevelMap;
  readonly error?: string;
}

/** The tracked products and their stock, for the Tracked products card. A failed read becomes a message on the card. */
const loadTracked = async (client: ReturnType<typeof fromAdmin>): Promise<TrackedRead> => {
  try {
    const products = await loadProducts(client, await findFlaggedProductIds(client));
    return { products, levels: await loadLevels(client, products.flatMap((p) => p.variants.map((v) => v.id))) };
  } catch (err) {
    logError("tracked products could not be read for Settings", err);
    return { products: [], levels: {}, error: friendlyMessage(err) };
  }
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const client = fromAdmin(admin);
  const [workspace, transfer, tracked] = await Promise.all([
    loadWorkspace(client),
    loadTransferSettings(client).catch((): TransferSettings => ({ sourceIds: [] as readonly string[], packSizes: DEFAULT_PACK_SIZES, predictive: DEFAULT_PREDICTIVE })),
    loadTracked(client),
  ]);
  // Groups store variant ids; the card shows names, so look them up (a failure only costs the names).
  const labels = await loadVariantLabels(client, transfer.packSizes.groups.flatMap((g) => g.variantIds)).catch(() => ({}));
  // Simulated sales are offered only where the server allows them; elsewhere nothing about them leaves the server.
  const { simulation = DEFAULT_SIMULATION, ...settings } = transfer;
  return { ...workspace, ...settings, labels, tracked, simulation: simulationAvailable() ? simulation : null };
};

export default function Settings() {
  const { sourceIds, packSizes, predictive, labels, tracked, simulation, ...workspace } = useLoaderData<typeof loader>();
  const { revalidate } = useRevalidator();
  return <KitSettingsView workspace={workspace} sourceIds={sourceIds} packSizes={packSizes} predictive={predictive} labels={labels} tracked={tracked} {...(simulation ? { simulation } : {})} onSettingsReset={() => revalidate()} />;
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
