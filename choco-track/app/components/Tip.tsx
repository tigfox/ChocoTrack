import type { ReactNode } from "react";

type Tone = "info" | "success" | "warning" | "critical" | "neutral";

interface Props {
  /** Unique on the page; only letters, digits, dashes and underscores survive. */
  readonly id: string;
  readonly tone: Tone;
  /** What the badge says at a glance. */
  readonly children: ReactNode;
  /** The longer explanation shown when the badge is hovered or focused. */
  readonly text: string;
}

const tipId = (id: string): string => `tip-${id.replace(/[^A-Za-z0-9_-]/g, "-")}`;

/** A colored badge with the longer explanation in a hover tooltip, so the list stays short and scannable. */
export function Tip({ id, tone, children, text }: Props) {
  return (
    <>
      <s-text interestFor={tipId(id)}>
        <s-badge tone={tone}>{children}</s-badge>
      </s-text>
      <s-tooltip id={tipId(id)}>{text}</s-tooltip>
    </>
  );
}
