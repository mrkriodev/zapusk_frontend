import { useEffect, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { t } from "../../i18n/i18n";

/* Общие элементы Фабрики в стиле сайта: скруглённые поля, кнопки-пилюли, карточки panel + ring */

export const fieldCls =
  "w-full rounded-2xl bg-card px-4 py-2.5 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:opacity-60 aria-[invalid=true]:ring-danger/70";

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "bg-card text-ink ring-1 ring-line-strong hover:bg-panel-2",
  ghost: "text-ink-2 hover:bg-panel-2 hover:text-ink",
  danger: "bg-danger text-white hover:opacity-90",
};

export function Btn({ variant = "secondary", size = "md", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" }) {
  const sz = size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm";
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-55 ${sz} ${BTN[variant]} ${className}`}
    />
  );
}

export function Panel({ title, actions, children, className = "", id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`rounded-2xl bg-panel ring-1 ring-line/70 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
          {title && <h2 className="min-w-0 text-[17px] font-medium tracking-tight text-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function Pill({ tone, children, title }: { tone: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>
      {children}
    </span>
  );
}

type FieldProps = { label: string; hint?: ReactNode; error?: string | null; required?: boolean; children: (id: string, describedBy?: string) => ReactNode; className?: string };
export function Field({ label, hint, error, required, children, className = "" }: FieldProps) {
  const id = useId();
  const hintId = hint || error ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-muted">
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      {children(id, hintId)}
      {error ? (
        <p id={hintId} className="mt-1 text-xs text-danger">{error}</p>
      ) : (
        hint && <p id={hintId} className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>
      )}
    </div>
  );
}

export function TextInput({ label, hint, error, required, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id, d) => <input id={id} aria-describedby={d} aria-invalid={!!error} aria-required={required} {...props} className={fieldCls} />}
    </Field>
  );
}

export function TextArea({ label, hint, error, required, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id, d) => <textarea id={id} aria-describedby={d} aria-invalid={!!error} {...props} className={`${fieldCls} resize-y`} />}
    </Field>
  );
}

export function Select({ label, hint, error, required, className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id, d) => (
        <select id={id} aria-describedby={d} aria-invalid={!!error} {...props} className={`${fieldCls} appearance-none bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10`} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}>
          {children}
        </select>
      )}
    </Field>
  );
}

/** Чип-переключатель (мультивыбор: материалы, контроль, уровни задания) */
export function Chip({ active, onClick, children, title, disabled }: { active: boolean; onClick: () => void; children: ReactNode; title?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`inline-flex min-h-8 max-w-full items-center gap-1 rounded-full px-3 py-1 text-left text-[13px] leading-tight transition-colors disabled:opacity-50 ${
        active ? "bg-accent-soft font-medium text-accent ring-1 ring-accent/50" : "bg-card text-ink-2 ring-1 ring-line hover:bg-panel-2"
      }`}
    >
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl px-1 py-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" />
      <span className="min-w-0">
        <span className="block text-sm text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Notice({ tone = "info", title, children, actions }: { tone?: "info" | "warning" | "danger" | "success"; title?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  const cls = { info: "bg-accent-soft ring-accent/20", warning: "bg-warning-soft ring-warning/25", danger: "bg-danger-soft ring-danger/25", success: "bg-success-soft ring-success/25" }[tone];
  const icon = { info: "text-accent", warning: "text-warning", danger: "text-danger", success: "text-success" }[tone];
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`flex flex-col gap-3 rounded-2xl p-4 ring-1 sm:flex-row sm:items-start ${cls}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${icon}`} strokeWidth={1.8} />
        <div className="min-w-0 text-sm text-ink-2">
          {title && <p className="font-medium text-ink">{title}</p>}
          {children && <div className={title ? "mt-1" : ""}>{children}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:pl-0">{actions}</div>}
    </div>
  );
}

/** Окно: по центру на компьютере, снизу на телефоне */
export function Dialog({ title, onClose, children, footer, wide, labelId }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; labelId?: string }) {
  const autoId = useId();
  const id = labelId ?? autoId;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={id} className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.22)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id={id} className="min-w-0 text-lg font-medium tracking-tight text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:justify-end sm:px-6">{footer}</div>}
      </div>
    </div>
  );
}

/** Пара «подпись — значение» */
export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 text-sm text-ink [overflow-wrap:anywhere]">{v === null || v === undefined || v === "" ? <span className="text-subtle">—</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}
