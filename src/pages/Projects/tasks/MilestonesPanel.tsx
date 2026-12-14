import { useState, type FormEvent } from "react";
import { CalendarDays, Check, Flag, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { Project } from "../../../api/repository/ProjectsApi";
import { useCreateMilestoneMutation, useDeleteMilestoneMutation, useGetMilestonesQuery, useUpdateMilestoneMutation, type Milestone } from "../../../api/repository/ProjectTasksApi";
import { errorText, fmtDate } from "../../../projects/roles";
import { milestoneProgress, taskRights } from "../../../projects/tasks";
import { card, danger, field, label, primary, secondary } from "../../../projects/styles";
import { t } from "../../../i18n/i18n";
import { Progress } from "./TaskBits";

function MilestoneForm({ project, milestone, onDone }: { project: Project; milestone?: Milestone; onDone: () => void }) {
  const [create, creating] = useCreateMilestoneMutation();
  const [update, updating] = useUpdateMilestoneMutation();
  const [title, setTitle] = useState(milestone?.title ?? "");
  const [description, setDescription] = useState(milestone?.description ?? "");
  const [dueOn, setDueOn] = useState(milestone?.due_on ?? "");
  const [error, setError] = useState<string | null>(null);
  const busy = creating.isLoading || updating.isLoading;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError(t("Укажите название этапа."));
    const body = { title: title.trim(), description: description.trim() || null, due_on: dueOn || null };
    try {
      if (milestone) await update({ projectId: project.id, id: milestone.id, ...body }).unwrap();
      else await create({ projectId: project.id, ...body }).unwrap();
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const idp = milestone ? `ms-${milestone.id}` : "ms-new";
  return (
    <form noValidate onSubmit={(e) => void submit(e)} data-testid="milestone-form" className={`${card} space-y-3`}>
      <div>
        <label htmlFor={`${idp}-title`} className={label}>{t("Название этапа")}</label>
        <input id={`${idp}-title`} value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); setError(null); }} aria-invalid={!!error && !title.trim()} className={field} />
      </div>
      <div>
        <label htmlFor={`${idp}-desc`} className={label}>{t("Описание")}</label>
        <textarea id={`${idp}-desc`} value={description} maxLength={5000} rows={2} onChange={(e) => setDescription(e.target.value)} className={`${field} h-auto resize-y py-2.5`} />
      </div>
      <div className="sm:w-56">
        <label htmlFor={`${idp}-due`} className={label}>{t("Срок этапа")}</label>
        <input id={`${idp}-due`} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className={field} />
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={secondary}>{t("Отмена")}</button>
        <button type="submit" disabled={busy} className={primary}>{milestone ? t("Сохранить") : t("Создать этап")}</button>
      </div>
    </form>
  );
}

function MilestoneCard({ project, m, active, onPick }: { project: Project; m: Milestone; active: boolean; onPick: () => void }) {
  const rights = taskRights(project.my_role, project.status === "archived");
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState(false);
  const [update, updating] = useUpdateMilestoneMutation();
  const [remove, removing] = useDeleteMilestoneMutation();
  const [error, setError] = useState<string | null>(null);
  const value = milestoneProgress(m);
  const done = m.status === "done";

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (err) { setError(errorText(err)); }
  };

  if (editing) return <li className="sm:col-span-2"><MilestoneForm project={project} milestone={m} onDone={() => setEditing(false)} /></li>;
  return (
    <li data-testid="milestone" data-milestone={m.id} data-status={m.status} data-overdue={m.overdue ? "1" : undefined}
      className={`rounded-2xl p-4 ring-1 transition-colors ${active ? "bg-accent-soft/50 ring-accent/60" : "bg-panel ring-line/70"}`}>
      <div className="flex items-start gap-2">
        <Flag className={`mt-0.5 h-4 w-4 shrink-0 ${done ? "text-success" : m.overdue ? "text-danger" : "text-muted"}`} strokeWidth={1.8} />
        <button type="button" data-action="filter-milestone" aria-pressed={active} onClick={onPick} className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium text-ink [overflow-wrap:anywhere] hover:underline">{m.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" strokeWidth={1.8} />{m.due_on ? t("до {date}", { date: fmtDate(m.due_on) }) : t("без срока")}</span>
            <span>{t("Задач: {done} из {total}", { done: m.tasks_done, total: m.tasks_total })}</span>
          </span>
        </button>
        {done && <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">{t("Завершён")}</span>}
        {m.overdue && <span className="shrink-0 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">{t("Просрочен")}</span>}
      </div>
      <div className="mt-3"><Progress value={value} tone={done ? "success" : m.overdue ? "danger" : "accent"} label={t("Прогресс этапа «{title}»: {n}%", { title: m.title, n: value })} /></div>
      {m.description && <p className="mt-2 line-clamp-2 text-xs text-ink-2">{m.description}</p>}
      {rights.milestones && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button type="button" data-action="milestone-status" disabled={updating.isLoading} onClick={() => void run(() => update({ projectId: project.id, id: m.id, status: done ? "open" : "done" }).unwrap())} className={secondary}>
            {done ? <><RotateCcw className="h-3.5 w-3.5" />{t("Открыть снова")}</> : <><Check className="h-3.5 w-3.5" />{t("Завершить этап")}</>}
          </button>
          <button type="button" data-action="milestone-edit" onClick={() => setEditing(true)} className={secondary} aria-label={t("Изменить этап «{title}»", { title: m.title })}><Pencil className="h-3.5 w-3.5" /></button>
          {!ask && <button type="button" data-action="milestone-delete" onClick={() => setAsk(true)} className={`${secondary} text-danger hover:bg-danger-soft`} aria-label={t("Удалить этап «{title}»", { title: m.title })}><Trash2 className="h-3.5 w-3.5" /></button>}
          {ask && (
            <span role="group" data-testid="milestone-delete-confirm" className="flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft py-1 pl-3 pr-1 text-xs text-ink">
              {t("Удалить этап? Задачи останутся без этапа.")}
              <button type="button" disabled={removing.isLoading} onClick={() => void run(() => remove({ projectId: project.id, id: m.id }).unwrap())} className={danger}>{t("Удалить")}</button>
              <button type="button" onClick={() => setAsk(false)} className={secondary}>{t("Отмена")}</button>
            </span>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </li>
  );
}

/** Этапы проекта с прогрессом и просрочкой; нажатие на этап — фильтр задач по нему */
export default function MilestonesPanel({ project, active, onPick }: { project: Project; active?: string; onPick: (id: string | undefined) => void }) {
  const rights = taskRights(project.my_role, project.status === "archived");
  const { data, isLoading, isError } = useGetMilestonesQuery(project.id);
  const [adding, setAdding] = useState(false);
  const items = data?.items ?? [];
  if (isLoading) return null;
  if (!items.length && !rights.milestones) return null;
  return (
    <section data-testid="milestones" aria-labelledby="ms-title" className="mb-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="ms-title" className="text-sm font-medium text-ink">{t("Этапы")}<span className="ml-1.5 text-xs text-muted">{items.length}</span></h2>
        {rights.milestones && !adding && <button type="button" data-action="add-milestone" onClick={() => setAdding(true)} className={secondary}><Plus className="h-3.5 w-3.5" />{t("Этап")}</button>}
      </div>
      {isError && <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить этапы.")}</p>}
      {adding && <div className="mb-3"><MilestoneForm project={project} onDone={() => setAdding(false)} /></div>}
      {!items.length && !adding && <p className="text-sm text-muted">{t("Этапов пока нет. Разбейте работу на этапы со сроками — прогресс посчитается по задачам.")}</p>}
      {items.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((m) => <MilestoneCard key={m.id} project={project} m={m} active={active === m.id} onPick={() => onPick(active === m.id ? undefined : m.id)} />)}
        </ul>
      )}
    </section>
  );
}
