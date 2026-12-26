import { useId, useRef, type ReactNode } from "react";
import { t } from "../i18n/i18n";
import { useDialogFocus } from "./useDialogFocus";

type Tone = "danger" | "accent";

type Props = {
  title: string;
  icon: ReactNode;
  /** Фон кружка с иконкой, например bg-danger-soft */
  iconBg: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  error?: string | null;
  tone?: Tone;
  /** На какую кнопку встаёт фокус при открытии; по умолчанию «Отмена» — безопасный выбор */
  focus?: "cancel" | "confirm";
  maxWidth?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

const TONE: Record<Tone, string> = {
  danger: "bg-danger-strong enabled:hover:bg-danger-strong-hover enabled:active:bg-danger-strong-active",
  accent: "bg-accent-strong enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active",
};

/** Окно подтверждения: фокус внутри окна, Escape и «Отмена» закрывают, после закрытия фокус возвращается на кнопку, открывшую окно */
export default function ConfirmDialog({ title, icon, iconBg, children, confirmLabel, busyLabel, busy = false, error, tone = "danger", focus = "cancel", maxWidth = "max-w-sm", onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialogFocus(ref, onCancel, !busy);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={busy ? undefined : onCancel} />
      <div ref={ref} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}
        className={`relative w-full ${maxWidth} rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)] focus:outline-none`}>
        <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-full ${iconBg}`}>{icon}</div>
        <h2 id={`${id}-title`} className="mb-2 text-xl font-medium tracking-tight text-ink">{title}</h2>
        <div id={`${id}-text`} className="mb-6 space-y-2 text-sm leading-relaxed text-muted">{children}</div>
        {error && <p role="alert" className="-mt-3 mb-4 text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} data-autofocus={focus === "cancel" ? "" : undefined}
            className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">
            {t("Отмена")}
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} data-autofocus={focus === "confirm" ? "" : undefined}
            className={`flex-1 rounded-full py-3 text-sm font-medium text-white transition-colors disabled:opacity-60 ${TONE[tone]}`}>
            {busy && busyLabel ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
