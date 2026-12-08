import type { TransferLine } from "../domain/suggest";
import { Tip } from "./Tip";

interface Props {
  readonly line: TransferLine;
  /** "Quantity x name". */
  readonly label: string;
  /** The route this line is on, to keep tooltip ids unique. */
  readonly routeKey: string;
  readonly destinationName: string;
  /** The restock day's name, when Predictive Inventory is on somewhere. */
  readonly restockDay?: string;
}

/** One line of a suggested transfer, with a colored badge for anything that needs explaining and the detail in its tooltip. */
export function TransferLineRow({ line, label, routeKey, destinationName, restockDay }: Props) {
  const day = restockDay ?? "the restock day";
  const id = `${routeKey}-${line.variantId}`;
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      <s-text>{`${line.quantity} x ${label}`}</s-text>
      {line.projected && (
        <Tip id={`${id}-projected`} tone="info" text={`Expected to be below the minimum by ${day}: about ${line.expectedSales ?? 0} sold by then.`}>
          {`Low by ${day}`}
        </Tip>
      )}
      {line.shortByDeadline && (
        <Tip id={`${id}-short`} tone="warning" text={`Even with this transfer it is expected to be below the minimum on ${day}.`}>
          {`Short on ${day}`}
        </Tip>
      )}
      {line.overMax && (
        <Tip id={`${id}-rounded`} tone="info" text={`Rounded up to a full box so ${destinationName} stays at its minimum.`}>
          Rounded up
        </Tip>
      )}
    </s-stack>
  );
}
