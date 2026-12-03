import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, ShieldOff, X } from "lucide-react";
import type { ApiError } from "../api";
import type { FemStatus } from "../types";

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
 primary: "bg-accent-strong text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active",
  secondary: "bg-card text-ink ring-1 ring-line-strong hover:bg-panel-2",
  danger: "bg-danger-strong text-white enabled:hover:bg-danger-strong-hover enabled:active:bg-danger-strong-active",
  ghost: "text-ink-2 hover:bg-panel-2",
};

export function Button({ variant = "secondary", size = "md", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  const sz = size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm";
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sz} ${VARIANTS[variant]} ${className}`}
    />
  );
}

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";
const TONES: Record<Tone, string> = {
  neutral: "bg-panel-2 text-ink-2",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  accent: "bg-accent-soft text-accent-text",
};

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

const STATUS: Record<string, [string, Tone]> = {
  active: ["Активен", "success"],
  blocked: ["Заблокирован", "danger"],
  queued: ["В очереди", "neutral"],
  pending: ["Ожидает", "neutral"],
  running: ["Выполняется", "accent"],
  done: ["Готово", "success"],
  succeeded: ["Готово", "success"],
  success: ["Готово", "success"],
  completed: ["Готово", "success"],
  failed: ["Ошибка", "danger"],
  error: ["Ошибка", "danger"],
  cancelled: ["Отменено", "warning"],
  canceled: ["Отменено", "warning"],
};

/** Человеческие метки статусов FEM-прогона; Record по FemStatus — новый статус в типе не останется без метки. */
const FEM_STATUS: Record<FemStatus, [string, Tone]> = {
  queued: ["В очереди", "neutral"],
  running: ["Выполняется", "accent"],
  ok: ["Готово", "success"],
  failed: ["Ошибка", "danger"],
  timed_out: ["Превышено время", "danger"],
  cancelling: ["Отменяется", "warning"],
  cancelled: ["Отменено", "warning"],
};

export function FemStatusBadge({ status }: { status: FemStatus | null | undefined }) {
  if (!status) return <span className="text-subtle">—</span>;
  const [label, tone] = FEM_STATUS[status] ?? [status, "neutral" as Tone];
  return <Badge tone={tone}>{label}</Badge>;
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-subtle">—</span>;
  const [label, tone] = STATUS[status] ?? [status, "neutral" as Tone];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Плитка показателя (Сводка, Инфраструктура). */
export function StatCard({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "danger" | "warning" }) {
  const color = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink";
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`tabular mt-1 text-[26px] font-semibold leading-tight tracking-tight ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = "", bodyClassName = "p-4 sm:p-5" }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-card ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          {title && <h2 className="mr-auto text-[15px] font-semibold text-ink">{title}</h2>}
          {actions}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 basis-64">
        {back}
        <h1 className="break-words text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = "Загрузка…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
      <Loader2 className="h-5 w-5 animate-spin" />
      {label}
    </div>
  );
}

export function Forbidden() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-line bg-card p-8 text-center">
      <ShieldOff className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} />
      <h1 className="mt-3 text-xl font-semibold text-ink">Нет доступа</h1>
      <p className="mt-2 text-sm text-muted">У вашей роли нет прав на этот раздел. Обратитесь к суперадминистратору.</p>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: ApiError | Error | string; onRetry?: () => void }) {
  if (typeof error !== "string" && "status" in error && error.status === 403) return <Forbidden />;
  const message = typeof error === "string" ? error : error.message;
  // 404 — запись не существует, повтор запроса ничего не изменит (A8)
  const canRetry = onRetry && !(typeof error !== "string" && "status" in error && error.status === 404);
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      {canRetry && (
        <Button size="sm" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-muted">{children}</div>;
}

/** Таблица с горизонтальной прокруткой на узких экранах. */
export function Table({ head, children, minWidth = 720 }: { head: ReactNode[]; children: ReactNode; minWidth?: number }) {
  return (
    <div className="thin-scroll overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-line bg-panel text-xs font-medium uppercase tracking-wide text-muted">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-4 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const td = "px-4 py-3 align-top text-ink";

export function Pagination({ total, limit, offset, onChange }: { total: number; limit: number; offset: number; onChange: (offset: number) => void }) {
  if (total <= limit && offset === 0) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm text-muted">
      <span className="tabular">
        {total ? `${offset + 1}–${Math.min(offset + limit, total)} из ${total.toLocaleString("ru-RU")}` : "0 записей"}
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" aria-label="Предыдущая страница" disabled={page <= 1} onClick={() => onChange(Math.max(0, offset - limit))}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="tabular px-2 text-ink">
          {page} / {pages}
        </span>
        <Button size="sm" variant="ghost" aria-label="Следующая страница" disabled={page >= pages} onClick={() => onChange(offset + limit)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/** Подтверждение необратимого шага без дополнительных полей. */
export function ConfirmModal({ title, children, confirmLabel, onConfirm, onClose }: { title: ReactNode; children: ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-sm text-ink-2">{children}</div>
    </Modal>
  );
}

export function Modal({ title, children, footer, onClose, wide }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; wide?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("textarea, input, select")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} className={`relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.25)] sm:rounded-3xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <h2 id={id} className="min-w-0 flex-1 text-base font-semibold text-ink">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-10 w-full rounded-xl border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-subtle outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20";

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
