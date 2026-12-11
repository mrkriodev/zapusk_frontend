import type { ProjectRole } from "../api/repository/ProjectsApi";
import type { Task, TaskStatus } from "../api/repository/ProjectTasksApi";
import { getLocale, t } from "../i18n/i18n";

// P4 «Задачи и этапы»: подписи статусов, права ролей (контракт P4.3) и сроки в поясе пользователя.

const STATUS: Record<TaskStatus, string> = { new: "Новая", in_progress: "В работе", review: "На проверке", done: "Готова" };
export const statusLabel = (s: TaskStatus | string) => t(STATUS[s as TaskStatus] ?? s);
/** Тон статуса: подложка и текст */
export const STATUS_TONE: Record<TaskStatus, string> = {
  new: "bg-panel-3 text-ink-2",
  in_progress: "bg-accent-soft text-accent-text",
  review: "bg-warning-soft text-warning",
  done: "bg-success-soft text-success",
};

/** Матрица P4.3: что можно роли. Фронт прячет недоступное, окончательно проверяет сервер (can_edit, can_delete у задачи). */
export function taskRights(role: ProjectRole | undefined, archived = false) {
  const live = !archived;
  const manage = role === "owner" || role === "architect";
  const engineer = role === "engineer";
  return {
    /** задачу создать: owner, architect; engineer — только себе */
    create: live && (manage || engineer),
    /** инженер ставит задачи только себе: без выбора ответственного, срока и этапа */
    selfOnly: live && engineer,
    /** этапы: создавать, менять, удалять — owner, architect */
    milestones: live && manage,
    /** назначить и переназначить, срок due_at, этап milestone_id — owner, architect */
    assign: live && manage,
    plan: live && manage,
    /** принять задачу (done) — owner, architect; инженер отправляет на проверку */
    accept: live && manage,
    /** инженер может взять себе неназначенную задачу */
    take: (task: Pick<Task, "assignee">) => live && engineer && task.assignee === null,
    /** статусы, которые можно выставить задаче */
    statuses: (task: Pick<Task, "can_edit" | "status">): TaskStatus[] => {
      if (!live || !task.can_edit) return [];
      return manage ? ["new", "in_progress", "review", "done"] : ["new", "in_progress", "review"];
    },
  };
}

/** Следующий шаг по статусу: кнопка-подсказка в карточке задачи */
export function nextStep(status: TaskStatus, accept: boolean): { to: TaskStatus; label: string } | null {
  if (status === "new") return { to: "in_progress", label: "Взять в работу" };
  if (status === "in_progress") return accept ? { to: "done", label: "Отметить готовой" } : { to: "review", label: "На проверку" };
  if (status === "review") return accept ? { to: "done", label: "Принять" } : null;
  return null;
}

/** Срок задачи: due_at в UTC → дата и время в поясе пользователя */
export const fmtDue = (iso: string) => new Date(iso).toLocaleString(getLocale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const pad = (n: number) => String(n).padStart(2, "0");
/** UTC → значение <input type="datetime-local"> в поясе пользователя */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** <input type="datetime-local"> (пояс пользователя) → ISO 8601 с поясом (Z), как требует контракт; пусто → null */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Прогресс этапа, 0..100 */
export const milestoneProgress = (m: { tasks_total: number; tasks_done: number }) => (m.tasks_total ? Math.round((m.tasks_done / m.tasks_total) * 100) : 0);
