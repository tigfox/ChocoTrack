import { useCallback, useRef, useState } from "react";
import type { LevelMap } from "../domain/tracking";
import { createLatest } from "../lib/latestOnly";
import { postInventory } from "../lib/postInventory";
import { requestTracked } from "../lib/requestTracked";
import type { ReportProduct } from "../shopify/trackedCatalog";

export type TrackedState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly products: readonly ReportProduct[]; readonly levels: LevelMap }
  | { readonly status: "error"; readonly message: string };

/**
 * The tracked products and their stock, read from the server the first time a card that needs them is opened (not with the
 * Settings page, which would read every tracked product on every visit). `load` is safe to call again and again.
 */
export function useTrackedProducts(): { readonly state: TrackedState; readonly load: () => void } {
  const [state, setState] = useState<TrackedState>({ status: "idle" });
  const requested = useRef(false);
  const latest = useRef(createLatest());
  const load = useCallback(() => {
    if (requested.current) return;
    requested.current = true;
    const ticket = latest.current.start();
    setState({ status: "loading" });
    void requestTracked(postInventory).then((result) => {
      if (!latest.current.isCurrent(ticket)) return;
      setState(result.ok ? { status: "ready", products: result.products, levels: result.levels } : { status: "error", message: result.message });
    });
  }, []);
  return { state, load };
}
