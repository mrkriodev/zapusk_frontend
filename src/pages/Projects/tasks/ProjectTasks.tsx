import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Box, Flag, ListPlus, Paperclip } from "lucide-react";
import { flatPages, isLabObject, useGetProjectMembersQuery, useGetProjectObjectsInfiniteQuery, type Project } from "../../../api/repository/ProjectsApi";
import { TASK_STATUSES, useGetMilestonesQuery, useListTasksInfiniteQuery, type TaskFilters, type TaskStatus } from "../../../api/repository/ProjectTasksApi";
import { MorePages } from "../../../projects/ProjectBits";
import { errorText } from "../../../projects/roles";
import { STATUS_TONE, statusLabel, taskRights } from "../../../projects/tasks";
import { card, primary, secondary } from "../../../projects/styles";
import SelectBox from "../../../components/SelectBox";
import { t } from "../../../i18n/i18n";
import MilestonesPanel from "./MilestonesPanel";
import TaskForm from "./TaskForm";
import { AssigneeLabel, DueLabel, StatusBadge } from "./TaskBits";

// P4 (ТЗ 9.6.5): вкладка «Задачи» — этапы с прогрессом, фильтры (в адресе страницы), список задач.
// Фильтры: status (несколько), assignee = me | none | @id, этап, объект, просроченные.

const FILTER_KEYS = ["status", "assignee", "milestone", "object", "overdue"] as const;

export default function ProjectTasks({ project }: { project: Project }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const rights = taskRights(project.my_role, project.status === "archived");
  const [creating, setCreating] = useState(false);
  const members = useGetProjectMembersQuery(project.id);
  const milestones = useGetMilestonesQuery(project.id);
  const objects = useGetProjectObjectsInfiniteQuery(project.id);

  const statuses = (params.get("status") ?? "").split(",").filter((s): s is TaskStatus => TASK_STATUSES.includes(s as TaskStatus));
  const assignee = params.get("assignee") ?? "";
  const milestone = params.get("milestone") ?? "";
  const object = params.get("object") ?? "";
  const overdue = params.get("overdue") === "1";
  // RTK Query сравнивает аргументы по значению — новый объект на каждой отрисовке запрос не повторяет
  const filters: TaskFilters = {
    status: statuses.join(",") || undefined,
    assignee: assignee || undefined,
    milestone_id: milestone || undefined,
    object_id: object || undefined,
    overdue: overdue || undefined,
  };
  const q = useListTasksInfiniteQuery({ projectId: project.id, filters });
  const tasks = flatPages(q.data);
  const filtered = FILTER_KEYS.some((k) => params.get(k));

  const setFilter = (key: (typeof FILTER_KEYS)[number], value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const toggleStatus = (s: TaskStatus) => {
    const set = new Set(statuses);
    if (set.has(s)) set.delete(s); else set.add(s);
    setFilter("status", TASK_STATUSES.filter((x) => set.has(x)).join(","));
  };
  const reset = () => {
    const next = new URLSearchParams(params);
    FILTER_KEYS.forEach((k) => next.delete(k));
    setParams(next, { replace: true });
  };
  /** карточка задачи — по своему адресу; фильтры списка едут с ней, вкладка понятна из пути */
  const open = (taskId: string) => {
    const keep = new URLSearchParams(params);
    keep.delete("tab");
    navigate({ pathname: `/projects/${project.id}/tasks/${taskId}`, search: keep.toString() });
  };
  // к задачам привязываются только объекты Лаборатории, сборки (P3) — нет
  const objectList = flatPages(objects.data).filter(isLabObject);

  return (
    <div data-testid="project-tasks">
      <MilestonesPanel project={project} active={milestone || undefined} onPick={(id) => setFilter("milestone", id)} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-ink">{t("Задачи")}{project.tasks && <span className="ml-1.5 text-xs text-muted">{project.tasks.total}</span>}</h2>
        {rights.create && <button type="button" data-action="add-task" onClick={() => setCreating(true)} className={primary}><ListPlus className="h-4 w-4" />{t("Новая задача")}</button>}
      </div>

      <div data-testid="task-filters" className="mb-3 space-y-2">
        <div role="group" aria-label={t("Статус")} className="flex flex-wrap gap-1.5">
          {TASK_STATUSES.map((s) => (
            <button key={s} type="button" data-filter-status={s} aria-pressed={statuses.includes(s)} onClick={() => toggleStatus(s)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${statuses.includes(s) ? `${STATUS_TONE[s]} ring-current/30` : "bg-card text-ink-2 ring-line-strong hover:bg-panel-2"}`}>
              {statusLabel(s)}
            </button>
          ))}
          <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${overdue ? "bg-danger-soft text-danger ring-danger/30" : "bg-card text-ink-2 ring-line-strong hover:bg-panel-2"}`}>
            <input type="checkbox" data-filter="overdue" checked={overdue} onChange={(e) => setFilter("overdue", e.target.checked ? "1" : undefined)} className="h-3.5 w-3.5 accent-[var(--color-danger)]" />
            {t("Просроченные")}
          </label>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <SelectBox variant="compact" aria-label={t("Ответственный")} data-filter="assignee" value={assignee} onChange={(e) => setFilter("assignee", e.target.value)}>
            <option value="">{t("Все ответственные")}</option>
            <option value="me">{t("Мои задачи")}</option>
            <option value="none">{t("Не назначены")}</option>
            {(members.data?.items ?? []).map((m) => <option key={m.user.id} value={m.user.handle}>@{m.user.handle}</option>)}
          </SelectBox>
          <SelectBox variant="compact" aria-label={t("Этап")} data-filter="milestone" value={milestone} onChange={(e) => setFilter("milestone", e.target.value)}>
            <option value="">{t("Все этапы")}</option>
            {(milestones.data?.items ?? []).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </SelectBox>
          <SelectBox variant="compact" aria-label={t("Объект")} data-filter="object" value={object} onChange={(e) => setFilter("object", e.target.value)}>
            <option value="">{t("Все объекты")}</option>
            {objectList.map((o) => <option key={o.object_id} value={o.object_id}>{o.title?.trim() || t("Без названия")}</option>)}
          </SelectBox>
        </div>
        {filtered && <button type="button" data-action="reset-filters" onClick={reset} className={secondary}>{t("Сбросить фильтры")}</button>}
      </div>

      {q.isLoading && <p className="py-8 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {q.isError && <p role="alert" className="py-4 text-sm text-danger">{errorText(q.error, "Не удалось загрузить задачи.")}</p>}
      {!q.isLoading && !q.isError && !tasks.length && (
        <div data-testid="tasks-empty" className={`${card} p-8 text-center text-sm text-ink-2`}>
          {filtered ? t("Под фильтр не попала ни одна задача.") : rights.create ? t("Задач пока нет. Создайте первую — назначьте ответственного и срок.") : t("Задач пока нет.")}
        </div>
      )}
      {tasks.length > 0 && (
        <ul data-testid="task-list" className="divide-y divide-line overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
          {tasks.map((task) => (
            <li key={task.id}>
              <button type="button" data-task-row={task.id} data-status={task.status} data-overdue={task.overdue ? "1" : undefined} onClick={() => open(task.id)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left transition-colors hover:bg-panel-2">
                <span className="w-10 shrink-0 text-xs tabular-nums text-muted">#{task.number}</span>
                <span className={`min-w-0 flex-1 basis-48 text-sm font-medium [overflow-wrap:anywhere] ${task.status === "done" ? "text-muted line-through" : "text-ink"}`}>{task.title}</span>
                <span className="flex flex-wrap items-center gap-2 pl-[52px] text-xs sm:pl-0">
                  <StatusBadge status={task.status} />
                  <AssigneeLabel assignee={task.assignee} />
                  {task.due_at && <DueLabel due={task.due_at} overdue={task.overdue} />}
                  {task.milestone && <span className="inline-flex max-w-40 items-center gap-1 truncate text-xs text-muted"><Flag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} /><span className="truncate">{task.milestone.title}</span></span>}
                  {task.objects.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted" title={t("Объекты")}><Box className="h-3.5 w-3.5" strokeWidth={1.8} />{task.objects.length}</span>}
                  {(task.files_count ?? 0) > 0 && (
                    <span data-task-files={task.files_count} className="inline-flex items-center gap-1 text-xs text-muted" title={t("Файлы")}>
                      <Paperclip aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} /><span aria-hidden="true">{task.files_count}</span>
                      <span className="sr-only">{t("файлов: {n}", { n: task.files_count ?? 0 })}</span>
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <MorePages q={q} />

      {creating && <TaskForm project={project} milestoneId={milestone || undefined} onClose={() => setCreating(false)} onCreated={(task) => { setCreating(false); open(task.id); }} />}
    </div>
  );
}
