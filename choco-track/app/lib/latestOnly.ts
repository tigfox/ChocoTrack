/**
 * "Latest request wins": each `start()` invalidates every earlier request, and so does `cancel()`. A response is applied only
 * if its request is still the current one, so a slow answer cannot overwrite a newer one or outlive a Refresh.
 */
export interface Latest {
  /** Begins a request and returns its ticket. */
  readonly start: () => number;
  readonly isCurrent: (ticket: number) => boolean;
  /** Invalidates whatever is in flight. */
  readonly cancel: () => void;
}

export const createLatest = (): Latest => {
  let current = 0;
  return {
    start: () => ++current,
    isCurrent: (ticket) => ticket === current,
    cancel: () => {
      current += 1;
    },
  };
};
