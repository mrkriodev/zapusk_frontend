import { Suspense, useEffect, useState } from "react";
import { Hand, Trash2, X } from "lucide-react";
import { flatPages, isLabObject, useGetProjectMembersQuery, useGetProjectObjectsInfiniteQuery, type Project } from "../../../api/repository/ProjectsApi";
import { TASK_STATUSES, useDeleteTaskMutation, useGetMilestonesQuery, useGetTaskQuery, useUpdateTaskMutation, type Task, type TaskPatch } from "../../../api/repository/ProjectTasksApi";
import { errorText, fmtDateTime, httpStatus } from "../../../projects/roles";
import { fromLocalInput, nextStep, statusLabel, taskRights, toLocalInput } from "../../../projects/tasks";
import { danger, field, label, primary, secondary } from "../../../projects/styles";
import SelectBox from "../../../components/SelectBox";
import { t } from "../../../i18n/i18n";
import { AssigneeLabel, DueLabel, ObjectsPicker, StatusBadge } from "./TaskBits";
import { lazyChunk } from "../../../utils/lazyChunk";
import { USER_FILES_ENABLED } from "../../../userFiles/formats";

// Файлы задачи — отдельный чанк; только у сервера с файлами задач (files_count в задаче, project_files.md): без него карточка прежняя
const TaskFiles = lazyChunk(() => import("./TaskFiles"));

function Body({ project, task, myHandle, onClose }: { project: Project; task: Task; myHandle?: string | null; onClose: () => void }) {
  const rights = taskRights(project.my_role, project.status === "archived");
  const [update, updating] = useUpdateTaskMutation();
  const [remove, removing] = useDeleteTaskMutation();
  const members = useGetProjectMembersQuery(project.id, { skip: !rights.assign });
  const milestones = useGetMilestonesQuery(project.id, { skip: !rights.plan });
  const objects = useGetProjectObjectsInfiniteQuery(project.id, { skip: !task.can_edit });
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [due, setDue] = useState(toLocalInput(task.due_at));
  const [objectIds, setObjectIds] = useState(task.objects.map((o) => o.object_id));
  const [askDelete, setAskDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const statuses = rights.statuses(task);
  const step = task.can_edit ? nextStep(task.status, rights.accept) : null;
  const editable = task.can_edit;
  const assigneeHandle = task.assignee?.type === "user" ? task.assignee.user.handle : "";

  // данные с сервера обновились (после PATCH) — подтягиваем поля формы прямо при отрисовке
  const [seen, setSeen] = useState(task.updated_at);
  if (seen !== task.updated_at) {
    setSeen(task.updated_at);
    setTitle(task.title); setDescription(task.description ?? ""); setDue(toLocalInput(task.due_at)); setObjectIds(task.objects.map((o) => o.object_id));
  }

  const patch = async (body: TaskPatch) => {
    setError(null); setSaved(false);
    try {
      await update({ projectId: project.id, taskId: task.id, ...body }).unwrap();
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    }
  };
  const dirty = title.trim() !== task.title || (description.trim() || null) !== (task.description ?? null)
    || (rights.plan && fromLocalInput(due) !== (task.due_at ? new Date(task.due_at).toISOString() : null))
    || objectIds.join() !== task.objects.map((o) => o.object_id).join();
  const save = () => {
    if (!title.trim()) return setError(t("Укажите название задачи."));
    const body: TaskPatch = {};
    if (title.trim() !== task.title) body.title = title.trim();
    if ((description.trim() || null) !== (task.description ?? null)) body.description = description.trim() || null;
    if (rights.plan && fromLocalInput(due) !== (task.due_at ? new Date(task.due_at).toISOString() : null)) body.due_at = fromLocalInput(due);
    if (objectIds.join() !== task.objects.map((o) => o.object_id).join()) body.object_ids = objectIds;
    void patch(body);
  };
  const doDelete = async () => {
    try {
      await remove({ projectId: project.id, taskId: task.id }).unwrap();
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <div className="thin-scroll -mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge status={task.status} />
          <AssigneeLabel assignee={task.assignee} />
          <DueLabel due={task.due_at} overdue={task.overdue} />
          {task.milestone && <span data-task-milestone className="rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink-2">{task.milestone.title}</span>}
        </div>

        {statuses.length > 0 && (
          <div>
            <p className={label} id="tc-status">{t("Статус")}</p>
            <div role="radiogroup" aria-labelledby="tc-status" data-testid="task-status" className="flex flex-wrap gap-1.5">
              {TASK_STATUSES.map((s) => {
                const allowed = statuses.includes(s);
                return (
                  <button key={s} type="button" role="radio" data-set-status={s} aria-checked={task.status === s} disabled={!allowed || updating.isLoading}
                    title={!allowed && s === "done" ? t("Принимает задачу владелец или архитектор — отправьте её на проверку.") : undefined}
                    onClick={() => task.status !== s && void patch({ status: s })}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${task.status === s ? "bg-accent-strong text-white ring-transparent" : "bg-card text-ink ring-line-strong enabled:hover:bg-panel-2"}`}>
                    {statusLabel(s)}
                  </button>
                );
              })}
            </div>
            {!rights.accept && <p className="mt-1.5 text-xs text-muted">{t("Принимает задачу владелец или архитектор — отправьте её на проверку.")}</p>}
            {step && <button type="button" data-action="next-step" disabled={updating.isLoading} onClick={() => void patch({ status: step.to })} className={`${primary} mt-2`}>{t(step.label)}</button>}
          </div>
        )}

        {rights.take(task) && myHandle && (
          <button type="button" data-action="take-task" disabled={updating.isLoading} onClick={() => void patch({ assignee: { handle: myHandle } })} className={primary}>
            <Hand className="h-4 w-4" />{t("Взять себе")}
          </button>
        )}

        {rights.assign && (
          <div>
            <label htmlFor="tc-assignee" className={label}>{t("Ответственный")}</label>
            <SelectBox id="tc-assignee" value={assigneeHandle} disabled={updating.isLoading}
              onChange={(e) => void patch({ assignee: e.target.value ? { handle: e.target.value } : null })}>
              <option value="">{t("Не назначена")}</option>
              {task.assignee?.type === "user" && !(members.data?.items ?? []).some((m) => m.user.handle === assigneeHandle) && <option value={assigneeHandle}>@{assigneeHandle}</option>}
              {(members.data?.items ?? []).map((m) => <option key={m.user.id} value={m.user.handle}>@{m.user.handle}{m.user.name ? ` · ${m.user.name}` : ""}</option>)}
            </SelectBox>
          </div>
        )}

        <div>
          <label htmlFor="tc-title" className={label}>{t("Название")}</label>
          <input id="tc-title" value={title} maxLength={300} readOnly={!editable} onChange={(e) => { setTitle(e.target.value); setSaved(false); }} className={field} />
        </div>
        <div>
          <label htmlFor="tc-desc" className={label}>{t("Описание")}</label>
          <textarea id="tc-desc" value={description} maxLength={10000} rows={4} readOnly={!editable} placeholder={editable ? undefined : t("Без описания")}
            onChange={(e) => { setDescription(e.target.value); setSaved(false); }} className={`${field} h-auto resize-y py-2.5`} />
        </div>
        {rights.plan && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tc-due" className={label}>{t("Срок выполнения")}</label>
              <input id="tc-due" type="datetime-local" value={due} onChange={(e) => { setDue(e.target.value); setSaved(false); }} className={field} />
            </div>
            <div>
              <label htmlFor="tc-ms" className={label}>{t("Этап")}</label>
              <SelectBox id="tc-ms" value={task.milestone?.id ?? ""} disabled={updating.isLoading} onChange={(e) => void patch({ milestone_id: e.target.value || null })}>
                <option value="">{t("Без этапа")}</option>
                {(milestones.data?.items ?? []).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
              </SelectBox>
            </div>
          </div>
        )}
        <fieldset>
          <legend className={label}>{t("Объекты")}</legend>
          {editable
            ? <ObjectsPicker objects={mergeObjects(flatPages(objects.data).filter(isLabObject), task.objects)} value={objectIds} onChange={(ids) => { setObjectIds(ids); setSaved(false); }} />
            : task.objects.length
              ? <ul data-testid="task-objects" className="flex flex-wrap gap-1.5">{task.objects.map((o) => <li key={o.object_id} className="rounded-full bg-panel-2 px-2.5 py-1 text-xs text-ink-2">{o.title ?? t("Объект недоступен")}</li>)}</ul>
              : <p className="text-sm text-muted">{t("Объекты не привязаны.")}</p>}
        </fieldset>
        {USER_FILES_ENABLED && task.files_count != null && (
          <Suspense fallback={<p className="text-xs text-muted">{t("Загрузка…")}</p>}><TaskFiles project={project} task={task} /></Suspense>
        )}
        <dl className="grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2">
          <div><dt className="inline">{t("Создал")}: </dt><dd className="inline text-ink-2">{task.created_by ? `@${task.created_by.handle}` : t("участник удалён")}, {fmtDateTime(task.created_at)}</dd></div>
          {task.done_at && <div><dt className="inline">{t("Готова")}: </dt><dd className="inline text-ink-2">{fmtDateTime(task.done_at)}</dd></div>}
        </dl>
        {!editable && !rights.take(task) && <p role="note" data-testid="task-readonly" className="rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-2">{project.status === "archived"
          ? t("Проект в архиве: задачи только для просмотра.")
          : task.status === "done"
            ? t("Задача закрыта. Изменить её может владелец или архитектор.")
            : t("Менять эту задачу может её ответственный, владелец или архитектор.")}</p>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {saved && !error && <p role="status" className="mt-3 text-sm text-success">{t("Сохранено.")}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {task.can_delete && !askDelete && <button type="button" data-action="delete-task" onClick={() => setAskDelete(true)} className={`${secondary} mr-auto text-danger hover:bg-danger-soft`}><Trash2 className="h-3.5 w-3.5" />{t("Удалить")}</button>}
        {askDelete && (
          <span role="group" data-testid="task-delete-confirm" className="mr-auto flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft py-1 pl-3 pr-1 text-xs text-ink">
            {t("Удалить задачу #{n}?", { n: task.number })}
            <button type="button" disabled={removing.isLoading} onClick={() => void doDelete()} className={danger}>{t("Удалить")}</button>
            <button type="button" onClick={() => setAskDelete(false)} className={secondary}>{t("Отмена")}</button>
          </span>
        )}
        <button type="button" onClick={onClose} className={secondary}>{t("Закрыть")}</button>
        {editable && <button type="button" data-action="save-task" disabled={!dirty || updating.isLoading} onClick={save} className={primary}>{t("Сохранить")}</button>}
      </div>
    </>
  );
}

/** привязанные объекты задачи могут быть за пределами загруженной страницы списка объектов */
function mergeObjects(list: { object_id: string; title: string | null }[], own: Task["objects"]) {
  const ids = new Set(list.map((o) => o.object_id));
  return [...own.filter((o) => !ids.has(o.object_id)), ...list];
}

/** Карточка задачи (P4.2): открывается по /projects/:id/tasks/:tid — туда же ведут уведомления collab.task.* */
export default function TaskCard({ project, taskId, myHandle, onClose }: { project: Project; taskId: string; myHandle?: string | null; onClose: () => void }) {
  const { data: task, error, isLoading } = useGetTaskQuery({ projectId: project.id, taskId });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="task-card-title" data-testid="task-card" data-task={task?.id}
        className="relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:max-w-xl sm:rounded-3xl sm:p-6">
        <div className="mb-3 flex items-start gap-3">
          <h2 id="task-card-title" className="min-w-0 flex-1 text-lg font-medium tracking-tight text-ink [overflow-wrap:anywhere]">
            {task ? <><span className="text-muted">#{task.number}</span> {task.title}</> : t("Задача")}
          </h2>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="rounded-full p-1.5 text-muted hover:bg-panel-2 hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        {isLoading && <p className="py-8 text-center text-sm text-muted">{t("Загрузка…")}</p>}
        {error && <p role="alert" data-testid="task-missing" className="py-8 text-center text-sm text-ink-2">{httpStatus(error) === 404 ? t("Задача не найдена: её удалили или у вас нет доступа к проекту.") : t("Не удалось загрузить задачу.")}</p>}
        {task && <Body key={task.id} project={project} task={task} myHandle={myHandle} onClose={onClose} />}
      </div>
    </div>
  );
}
