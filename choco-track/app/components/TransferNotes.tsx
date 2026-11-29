import type { NotStocked, SuggestResult } from "../domain/suggest";
import { Tip } from "./Tip";

const NAMES_SHOWN = 8;

interface Props {
  readonly plan: SuggestResult;
  readonly locationName: (id: string) => string;
  readonly labelOf: (variantId: string) => string;
  readonly restockDay?: string;
  /** Set when Predictive Inventory is on but sales could not be used in full, or are simulated. */
  readonly forecastNote?: string;
}

const names = (labels: readonly string[]): string =>
  labels.length <= NAMES_SHOWN ? labels.join(", ") : `${labels.slice(0, NAMES_SHOWN).join(", ")} and ${labels.length - NAMES_SHOWN} more`;

/** The variants that cannot go to each destination, in the order the destinations first appear. */
const byDestination = (list: readonly NotStocked[]): ReadonlyArray<readonly [string, readonly string[]]> => [
  ...list.reduce((groups, n) => new Map(groups).set(n.destinationId, [...(groups.get(n.destinationId) ?? []), n.variantId]), new Map<string, readonly string[]>()),
];

/** Short colored badges across the top of the list; each explains itself on hover. */
export function TransferNotes({ plan, locationName, labelOf, restockDay, forecastNote }: Props) {
  const day = restockDay ?? "the restock day";
  const projected = plan.transfers.reduce((n, t) => n + t.lines.filter((l) => l.projected).length, 0);
  const unstocked = byDestination(plan.notStocked ?? []);
  if (!forecastNote && projected === 0 && unstocked.length === 0) return null;
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      {forecastNote && (
        <Tip id="forecast-note" tone="warning" text={forecastNote}>
          {forecastNote.startsWith("Simulated") ? "Simulated sales" : "Forecast limited"}
        </Tip>
      )}
      {projected > 0 && (
        <Tip
          id="forecast-added"
          tone="info"
          text={`${projected} item${projected === 1 ? " is" : "s are"} included because ${projected === 1 ? "it is" : "they are"} expected to fall below the minimum by ${day}.`}
        >
          {`${projected} added by the ${day} forecast`}
        </Tip>
      )}
      {unstocked.map(([destinationId, ids]) => (
        <Tip
          key={destinationId}
          id={`not-stocked-${destinationId}`}
          tone="warning"
          text={`Left off the transfer because Shopify has no stock record for ${ids.length === 1 ? "it" : "them"} at ${locationName(destinationId)}: ${names(ids.map(labelOf))}. Stock ${ids.length === 1 ? "it" : "them"} there in Shopify first.`}
        >
          {`${ids.length} not stocked at ${locationName(destinationId)}`}
        </Tip>
      ))}
    </s-stack>
  );
}
