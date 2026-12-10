import { useModal } from "../hooks/useModal";

interface DialogProps {
  readonly open: boolean;
  /** Called if the person dismisses the dialog (Esc); the read carries on and the numbers still appear. */
  readonly onDismiss: () => void;
}

/** The "working" dialog shown while recent orders are read. It has no buttons: it closes itself when the read ends. */
export function PredictSalesDialog({ open, onDismiss }: DialogProps) {
  const ref = useModal(open, onDismiss);
  return (
    <s-modal ref={ref} heading="Predict Sales" id="predict-sales-modal">
      <s-stack gap="base" alignItems="center">
        <s-spinner accessibilityLabel="Working" size="large" />
        <s-text>Reading recent orders to estimate weekly sales. This can take a few seconds.</s-text>
      </s-stack>
    </s-modal>
  );
}

interface BannerProps {
  readonly note: string | undefined;
  /** True when no numbers could be had: a warning. Otherwise the note is information (simulated or possibly short numbers). */
  readonly failed: boolean;
  readonly onDismiss?: () => void;
}

/** What to tell the person after Predict Sales, when there is something to say. */
export function PredictSalesBanner({ note, failed, onDismiss }: BannerProps) {
  if (!note) return null;
  return (
    <s-banner tone={failed ? "warning" : "info"} dismissible {...(onDismiss ? { onDismiss } : {})}>
      {note}
    </s-banner>
  );
}
