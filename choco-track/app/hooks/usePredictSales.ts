import { useCallback, useRef, useState } from "react";
import type { WeeklySalesByLocation, WeeklySalesMap } from "../domain/weeklySales";
import { createLatest } from "../lib/latestOnly";
import { postInventory } from "../lib/postInventory";
import { requestWeeklySales } from "../lib/requestWeeklySales";

export interface PredictSales {
  /** Average units sold a week per variant; undefined until Predict Sales has run (and after Refresh). */
  readonly weekly: WeeklySalesMap | undefined;
  /** The same averages per location; undefined until Predict Sales has run, or when the server sent none. */
  readonly byLocation: WeeklySalesByLocation | undefined;
  readonly note: string | undefined;
  readonly failed: boolean;
  readonly loading: boolean;
  /** Reads recent sales. Ignored while a read is already running. */
  readonly run: () => void;
  /** Forgets the numbers and discards any read still in flight (Refresh). */
  readonly clear: () => void;
  readonly dismissNote: () => void;
}

/** State for the Predict Sales button. The orders read is expensive, so it happens only when asked and is kept until cleared. */
export function usePredictSales(): PredictSales {
  const [weekly, setWeekly] = useState<WeeklySalesMap | undefined>();
  const [byLocation, setByLocation] = useState<WeeklySalesByLocation | undefined>();
  const [note, setNote] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(createLatest());
  // Set the moment a read starts, before any state update lands, so a quick second press does not start a second read.
  const running = useRef(false);

  const run = useCallback(() => {
    if (running.current) return;
    running.current = true;
    const ticket = latest.current.start();
    setLoading(true);
    setNote(undefined);
    void requestWeeklySales(postInventory).then((result) => {
      if (!latest.current.isCurrent(ticket)) return; // Refresh replaced it
      running.current = false;
      setWeekly(result.failed ? undefined : result.weekly);
      setByLocation(result.failed ? undefined : result.byLocation);
      setNote(result.note);
      setFailed(result.failed === true);
      setLoading(false);
    });
  }, []);

  const clear = useCallback(() => {
    latest.current.cancel();
    running.current = false;
    setWeekly(undefined);
    setByLocation(undefined);
    setNote(undefined);
    setFailed(false);
    setLoading(false);
  }, []);

  const dismissNote = useCallback(() => setNote(undefined), []);

  return { weekly, byLocation, note, failed, loading, run, clear, dismissNote };
}
