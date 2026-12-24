export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What a staff member chose last time. Per-browser convenience only; never required. */
export interface Preferences {
  /** Inventory report columns this browser has hidden. */
  readonly hiddenLocationIds?: readonly string[];
}

const KEY = "choco-track:prefs";

/** Reads the saved choices. Anything unknown (such as fields older versions saved) is ignored. */
export const readPreferences = (storage: StorageLike | undefined): Preferences => {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const hidden = (parsed as Record<string, unknown>).hiddenLocationIds;
    return Array.isArray(hidden) ? { hiddenLocationIds: hidden.filter((id): id is string => typeof id === "string") } : {};
  } catch {
    return {};
  }
};

export const writePreferences = (storage: StorageLike | undefined, update: Preferences): void => {
  try {
    storage?.setItem(KEY, JSON.stringify({ ...readPreferences(storage), ...update }));
  } catch {
    // Storage can be blocked (private windows); the app works the same without it.
  }
};
