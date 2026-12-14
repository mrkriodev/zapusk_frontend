import { AlarmClock, Bot, CircleDashed } from "lucide-react";
import type { Assignee, TaskStatus } from "../../../api/repository/ProjectTasksApi";
import { STATUS_TONE, fmtDue, statusLabel } from "../../../projects/tasks";
import { UserDot } from "../../../projects/ProjectBits";
import { t } from "../../../i18n/i18n";

export function StatusBadge({ status }: { status: TaskStatus }) {
  return <span data-status-badge={status} className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[status]}`}>{statusLabel(status)}</span>;
}

export function AssigneeLabel({ assignee }: { assignee: Assignee }) {
  if (assignee?.type === "user") {
    return (
      <span data-assignee={assignee.user.handle} className="inline-flex min-w-0 items-center gap-1.5">
        <UserDot user={assignee.user} size="sm" />
        <span className="min-w-0 truncate text-ink-2">@{assignee.user.handle}</span>
      </span>
    );
  }
  if (assignee?.type === "assistant") return <span data-assignee="assistant" className="inline-flex items-center gap-1.5 text-ink-2"><Bot className="h-4 w-4 text-muted" />{t("ИИ-ассистент")}</span>;
  return <span data-assignee="none" className="inline-flex items-center gap-1.5 text-muted"><CircleDashed className="h-4 w-4" strokeWidth={1.6} />{t("Не назначена")}</span>;
}

/** Срок задачи в поясе пользователя; просроченная — красным с пометкой */
export function DueLabel({ due, overdue }: { due: string | null; overdue: boolean }) {
  if (!due) return <span className="text-muted">{t("без срока")}</span>;
  return (
    <span data-overdue={overdue ? "1" : undefined} className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-danger" : "text-ink-2"}`}>
      <AlarmClock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
      <time dateTime={due}>{fmtDue(due)}</time>
      {overdue && <span className="sr-only">, {t("просрочена")}</span>}
    </span>
  );
}

export function Progress({ value, tone = "accent", label }: { value: number; tone?: "accent" | "danger" | "success"; label: string }) {
  const bar = tone === "danger" ? "bg-danger" : tone === "success" ? "bg-success" : "bg-accent";
  return (
    <span role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label} className="block h-1.5 w-full overflow-hidden rounded-full bg-panel-3">
      <span className={`block h-full rounded-full ${bar}`} style={{ width: `${value}%` }} />
    </span>
  );
}

/** Выбор объектов проекта для задачи (не больше 50) */
export function ObjectsPicker({ objects, value, onChange }: { objects: { object_id: string; title: string | null }[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (!objects.length) return <p className="text-sm text-muted">{t("В проекте пока нет объектов.")}</p>;
  const picked = new Set(value);
  return (
    <ul data-testid="task-objects-picker" className="thin-scroll max-h-44 space-y-1 overflow-y-auto">
      {objects.map((o) => (
        <li key={o.object_id}>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-panel-2">
            <input type="checkbox" data-pick-object={o.object_id} checked={picked.has(o.object_id)} disabled={!picked.has(o.object_id) && picked.size >= 50}
              onChange={(e) => onChange(e.target.checked ? [...value, o.object_id] : value.filter((x) => x !== o.object_id))} className="h-4 w-4 accent-[var(--color-accent)]" />
            <span className="min-w-0 truncate">{o.title?.trim() || t("Без названия")}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
