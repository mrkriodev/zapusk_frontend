import { useEffect, useState, type FormEvent } from "react";
import { ListPlus, X } from "lucide-react";
import { flatPages, isLabObject, useGetProjectMembersQuery, useGetProjectObjectsInfiniteQuery, type Project } from "../../../api/repository/ProjectsApi";
import { useCreateTaskMutation, useGetMilestonesQuery, type Task } from "../../../api/repository/ProjectTasksApi";
import { errorText } from "../../../projects/roles";
import { fromLocalInput, taskRights } from "../../../projects/tasks";
import { field, label, primary, secondary } from "../../../projects/styles";
import SelectBox from "../../../components/SelectBox";
import { t } from "../../../i18n/i18n";
import { ObjectsPicker } from "./TaskBits";

/** Новая задача (P4.2): owner и architect — с ответственным, сроком и этапом; engineer — только себе, без срока и этапа */
export default function TaskForm({ project, milestoneId, onClose, onCreated }: { project: Project; milestoneId?: string; onClose: () => void; onCreated: (task: Task) => void }) {
  const rights = taskRights(project.my_role, project.status === "archived");
  const [create, { isLoading }] = useCreateTaskMutation();
  const members = useGetProjectMembersQuery(project.id);
  const milestones = useGetMilestonesQuery(project.id, { skip: !rights.plan });
  const objects = useGetProjectObjectsInfiniteQuery(project.id);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [milestone, setMilestone] = useState(milestoneId ?? "");
  const [objectIds, setObjectIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !isLoading) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isLoading, onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError(t("Укажите название задачи."));
    const body = {
      projectId: project.id, title: title.trim(), description: description.trim() || null,
      ...(objectIds.length ? { object_ids: objectIds } : {}),
      // инженер: ответственный — он сам (assignee не передаём), срок и этап не ставит
      ...(rights.assign && assignee ? { assignee: { handle: assignee } } : {}),
      ...(rights.plan && due ? { due_at: fromLocalInput(due) } : {}),
      ...(rights.plan && milestone ? { milestone_id: milestone } : {}),
    };
    try {
      const task = await create(body).unwrap();
      onCreated(task);
    } catch (err) {
      setError(errorText(err, "Не удалось создать задачу. Попробуйте ещё раз."));
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/35" onClick={isLoading ? undefined : onClose} />
      <form noValidate onSubmit={(e) => void submit(e)} role="dialog" aria-modal="true" aria-labelledby="task-new-title" data-testid="task-form"
        className="relative flex max-h-[90vh] w-full flex-col rounded-t-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft"><ListPlus className="h-5 w-5 text-accent-text" strokeWidth={1.8} /></span>
          <div className="min-w-0 flex-1">
            <h2 id="task-new-title" className="text-xl font-medium tracking-tight text-ink">{t("Новая задача")}</h2>
            {rights.selfOnly && <p className="mt-0.5 text-sm text-muted">{t("Задача будет назначена вам. Срок и этап ставят владелец и архитектор.")}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="rounded-full p-1.5 text-muted hover:bg-panel-2 hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        <div className="thin-scroll -mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
          <div>
            <label htmlFor="tf-title" className={label}>{t("Название")}</label>
            <input id="tf-title" autoFocus value={title} maxLength={300} onChange={(e) => { setTitle(e.target.value); setError(null); }} aria-invalid={!!error && !title.trim()} className={field} />
          </div>
          <div>
            <label htmlFor="tf-desc" className={label}>{t("Описание")}</label>
            <textarea id="tf-desc" value={description} maxLength={10000} rows={3} onChange={(e) => setDescription(e.target.value)} className={`${field} h-auto resize-y py-2.5`} />
          </div>
          {rights.assign && (
            <div>
              <label htmlFor="tf-assignee" className={label}>{t("Ответственный")}</label>
              <SelectBox id="tf-assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">{t("Не назначена")}</option>
                {(members.data?.items ?? []).map((m) => <option key={m.user.id} value={m.user.handle}>@{m.user.handle}{m.user.name ? ` · ${m.user.name}` : ""}</option>)}
              </SelectBox>
            </div>
          )}
          {rights.plan && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="tf-due" className={label}>{t("Срок выполнения")}</label>
                <input id="tf-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
              </div>
              <div>
                <label htmlFor="tf-ms" className={label}>{t("Этап")}</label>
                <SelectBox id="tf-ms" value={milestone} onChange={(e) => setMilestone(e.target.value)}>
                  <option value="">{t("Без этапа")}</option>
                  {(milestones.data?.items ?? []).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                </SelectBox>
              </div>
            </div>
          )}
          <fieldset>
            <legend className={label}>{t("Объекты")}</legend>
            <ObjectsPicker objects={flatPages(objects.data).filter(isLabObject)} value={objectIds} onChange={setObjectIds} />
          </fieldset>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>{t("Отмена")}</button>
          <button type="submit" disabled={isLoading} className={primary}>{t("Создать задачу")}</button>
        </div>
      </form>
    </div>
  );
}
