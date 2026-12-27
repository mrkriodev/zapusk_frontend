import { Suspense, useState, type FormEvent } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Archive, ArrowLeft, CalendarDays, ListChecks, LogIn, Pencil, Trash2 } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { useGetMeQuery } from "../../api/repository/AuthApi";
import { useDeleteWorkProjectMutation, useGetProjectMembersQuery, useGetProjectQuery, useUpdateProjectMutation, type Project } from "../../api/repository/ProjectsApi";
import { can, errorText, fmtTerm, httpStatus, termProgress } from "../../projects/roles";
import { RoleBadge, TermBar, UserDot, UserStack } from "../../projects/ProjectBits";
import { card, danger, field, label, primary, secondary } from "../../projects/styles";
import { brandName, t } from "../../i18n/i18n";
import Seo from "../../seo/Seo";
import seo from "../../seo/pages.json";
import ProjectObjects from "./ProjectObjects";
import ProjectMembers from "./ProjectMembers";
import ProjectJournal from "./ProjectJournal";
import ProjectTasks from "./tasks/ProjectTasks";
import TaskCard from "./tasks/TaskCard";
import AssemblyCard from "./assemblies/AssemblyCard";
import ProjectLinks from "./ProjectLinks";
import { USER_FILES_ENABLED } from "../../userFiles/formats";

// Вкладка «Файлы» с карточкой «Как я понял» — отдельный чанк, грузится при открытии вкладки
const ProjectFiles = lazyChunk(() => import("./ProjectFiles"));

// P2 (ТЗ 9.6.3): карточка проекта — шапка и вкладки «Объекты», «Задачи», «Участники», «Журнал».
// P4: «Задачи» с этапами; карточка задачи — /projects/:id/tasks/:taskId поверх вкладки.
// P3: сборки — в «Объектах»; карточка сборки — /projects/:id/assemblies/:assemblyId (new — создание) поверх вкладки.
// P5: вкладка «Ссылки» (внешняя ссылка, links_manage) — владельцу и архитекторам.
// Файлы проекта (за флагом «Моих файлов»): вкладка «Файлы» — те же /user-files?project_id, счётчик из files_count.
// Ядро, Чат, Ассистент — следующие этапы, здесь их пока нет.

type Tab = "objects" | "tasks" | "files" | "members" | "links" | "journal";
const TABS: { id: Tab; label: string }[] = [
  { id: "objects", label: "Объекты" },
  { id: "tasks", label: "Задачи" },
  { id: "files", label: "Файлы" },
  { id: "members", label: "Участники" },
  { id: "links", label: "Ссылки" },
  { id: "journal", label: "Журнал" },
];

function EditForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const rights = can(project.my_role, project.status === "archived");
  const [update, { isLoading }] = useUpdateProjectMutation();
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? "");
  const [startsOn, setStartsOn] = useState(project.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(project.ends_on ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (rights.admin && !title.trim()) return setError(t("Укажите название проекта."));
    if (startsOn && endsOn && endsOn < startsOn) return setError(t("Окончание не может быть раньше начала."));
    // Название меняет только владелец; описание и сроки — владелец и архитектор (milestones)
    const body = { id: project.id, description: description.trim() || null, starts_on: startsOn || null, ends_on: endsOn || null, ...(rights.admin ? { title: title.trim() } : {}) };
    try {
      await update(body).unwrap();
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} data-testid="project-edit" className="mt-4 space-y-3 border-t border-line pt-4">
      {rights.admin && (
        <div>
          <label htmlFor="pe-title" className={label}>{t("Название")}</label>
          <input id="pe-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={field} />
        </div>
      )}
      <div>
        <label htmlFor="pe-desc" className={label}>{t("Описание")}</label>
        <textarea id="pe-desc" value={description} maxLength={5000} rows={3} onChange={(e) => setDescription(e.target.value)} className={`${field} h-auto resize-y py-2.5`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="pe-start" className={label}>{t("Начало")}</label><input id="pe-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={field} /></div>
        <div><label htmlFor="pe-end" className={label}>{t("Окончание")}</label><input id="pe-end" type="date" value={endsOn} min={startsOn || undefined} onChange={(e) => setEndsOn(e.target.value)} className={field} /></div>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={secondary}>{t("Отмена")}</button>
        <button type="submit" disabled={isLoading} className={primary}>{t("Сохранить")}</button>
      </div>
    </form>
  );
}

function Header({ project }: { project: Project }) {
  const navigate = useNavigate();
  const archived = project.status === "archived";
  const rights = can(project.my_role, archived);
  const members = useGetProjectMembersQuery(project.id);
  const [editing, setEditing] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [remove, removing] = useDeleteWorkProjectMutation();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const term = fmtTerm(project.starts_on, project.ends_on);
  const progress = termProgress(project.starts_on, project.ends_on);

  const doDelete = async () => {
    try {
      await remove({ id: project.id, cascade: (project.files_count ?? 0) > 0 }).unwrap();
      navigate("/projects", { replace: true });
    } catch (err) {
      setDeleteError(errorText(err));
    }
  };

  return (
    <section data-testid="project-header" className={`${card} sm:p-6`}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-xl font-medium tracking-tight text-ink [overflow-wrap:anywhere] sm:text-[26px]">{project.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {archived && <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning"><Archive className="h-3.5 w-3.5" />{t("В архиве")}</span>}
          <RoleBadge role={project.my_role} mine />
        </div>
      </div>
      {archived && <p role="status" data-testid="project-archived-note" className="mt-2 text-sm text-ink-2">{t("Проект в архиве: менять участников и объекты нельзя. Выйти из проекта и убрать свой объект можно.")}</p>}
      {project.tasks && project.tasks.total > 0 && !editing && (
        <p data-testid="project-tasks-summary" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
          <span className="inline-flex items-center gap-1.5"><ListChecks className="h-4 w-4 text-muted" strokeWidth={1.8} />{t("Задачи: {done} из {total} готово", { done: project.tasks.done, total: project.tasks.total })}</span>
          {project.tasks.overdue > 0 && <span data-overdue className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">{t("Просрочено: {n}", { n: project.tasks.overdue })}</span>}
        </p>
      )}
      {project.description && !editing && <p data-testid="project-description" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2">{project.description}</p>}

      {!editing && (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted">{t("Владелец")}</dt>
            <dd data-testid="project-owner" className="mt-1 flex min-w-0 items-center gap-2">
              <UserDot user={project.owner} size="sm" />
              <span className="min-w-0 truncate"><span className="font-medium text-ink">@{project.owner.handle}</span>{project.owner.name && <span className="text-muted"> · {project.owner.name}</span>}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">{t("Участники")}</dt>
            <dd className="mt-1 flex items-center gap-2">
              <UserStack users={(members.data?.items ?? []).map((m) => m.user)} total={project.members_count} />
              <span className="text-ink-2">{project.members_count}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">{t("Сроки")}</dt>
            <dd className="mt-1 space-y-1.5">
              <span className="flex items-center gap-1.5 text-ink-2"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.8} />{term || t("не заданы")}</span>
              {progress != null && <TermBar value={progress} />}
            </dd>
          </div>
        </dl>
      )}

      {editing ? <EditForm project={project} onDone={() => setEditing(false)} /> : (rights.editTerms || rights.admin) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {rights.editTerms && <button type="button" data-action="edit" onClick={() => setEditing(true)} className={secondary}><Pencil className="h-3.5 w-3.5" />{t("Изменить описание и сроки")}</button>}
          {rights.admin && !askDelete && <button type="button" data-action="delete-project" onClick={() => setAskDelete(true)} className={`${secondary} text-danger hover:bg-danger-soft`}><Trash2 className="h-3.5 w-3.5" />{t("Удалить проект")}</button>}
          {askDelete && (
            <span role="group" data-testid="delete-project-confirm" className="flex flex-wrap items-center gap-2 rounded-full bg-danger-soft py-1 pl-3 pr-1 text-xs text-ink">
              {(project.files_count ?? 0) > 0
                ? t("Удалить проект «{title}» вместе с файлами ({n})? Объекты останутся у авторов.", { title: project.title, n: project.files_count ?? 0 })
                : t("Удалить проект «{title}»? Объекты останутся у авторов.", { title: project.title })}
              <button type="button" onClick={() => void doDelete()} disabled={removing.isLoading} className={danger}>{t("Удалить")}</button>
              <button type="button" onClick={() => setAskDelete(false)} className={secondary}>{t("Отмена")}</button>
            </span>
          )}
        </div>
      )}
      {deleteError && <p role="alert" className="mt-2 text-sm text-danger">{deleteError}</p>}
    </section>
  );
}

export default function ProjectPage() {
  const { id = "", taskId, assemblyId } = useParams();
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const me = useGetMeQuery(undefined, { skip: !token }).data ?? user;
  const [params, setParams] = useSearchParams();
  const { data: project, isLoading, error } = useGetProjectQuery(id, { skip: !token || !id });
  const rights = can(project?.my_role, project?.status === "archived");
  const tabs = TABS.filter((tab) => (tab.id !== "journal" || rights.viewAudit) && (tab.id !== "links" || rights.manageLinks) && (tab.id !== "files" || USER_FILES_ENABLED));
  const asked = params.get("tab") as Tab | null;
  const tab: Tab = taskId ? "tasks" : assemblyId ? "objects" : tabs.some((x) => x.id === asked) ? (asked as Tab) : "objects";
  /** вкладку меняем через адрес: из карточки задачи /projects/:id/tasks/:taskId — обратно на /projects/:id */
  const switchTab = (next: Tab) => {
    if (taskId || assemblyId) navigate({ pathname: `/projects/${id}`, search: next === "objects" ? "" : `?tab=${next}` });
    else setParams(next === "objects" ? {} : { tab: next }, { replace: true });
  };
  const closeTask = () => {
    const rest = new URLSearchParams(params);
    rest.set("tab", "tasks");
    navigate({ pathname: `/projects/${id}`, search: `?${rest.toString()}` });
  };

  return (
    <Layout title={project?.title ?? t("Проект")}>
      {/* Заголовок вкладки с именем проекта; пока грузится (или ошибка) — общий «Проекты | ЗАПУСК» из PageMeta */}
      {project && <Seo title={`${project.title} — ${t("Проекты")} | ${brandName()}`} description={seo.pages[0].description} noindex />}
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-4xl pt-4">
          <Link to={project && project.my_role !== "owner" ? "/projects?tab=member" : "/projects"} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" />{t("Проекты")}
          </Link>
          {/* Пока проекта нет на экране (гость, загрузка, ошибка), заголовок страницы — для экранного диктора */}
          {!project && <h1 className="sr-only">{t("Проект")}</h1>}
          {/* Гость по прямой ссылке: заглушка со входом (пункта «Проекты» в меню у него нет) */}
          {!token && (
            <div data-testid="projects-guest" className={`${card} flex flex-col items-center p-8 text-center`}>
              <p className="text-sm text-ink-2">{t("Проекты доступны после входа.")}</p>
              <button type="button" onClick={() => authStore.openDialog("login")} className={`${primary} mt-4`}><LogIn className="h-4 w-4" />{t("Войти")}</button>
            </div>
          )}
          {isLoading && <p className="py-10 text-center text-sm text-muted">{t("Загрузка…")}</p>}
          {error && (
            <div role="alert" data-testid="project-missing" className={`${card} p-8 text-center text-sm text-ink-2`}>
              {httpStatus(error) === 404 ? t("Проект не найден или у вас нет к нему доступа.") : t("Не удалось загрузить проект.")}
            </div>
          )}
          {project && (
            <>
              <Header project={project} />
              <div role="tablist" aria-label={t("Разделы проекта")} className="thin-scroll mt-5 flex gap-1 overflow-x-auto border-b border-line">
                {tabs.map((x) => (
                  <button key={x.id} type="button" role="tab" data-tab={x.id} aria-selected={tab === x.id}
                    onClick={() => switchTab(x.id)}
                    className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${tab === x.id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>
                    {t(x.label)}
                    {x.id === "objects" && <span className="ml-1.5 text-xs text-muted">{project.objects_count}</span>}
                    {x.id === "tasks" && project.tasks && <span className="ml-1.5 text-xs text-muted">{project.tasks.total - project.tasks.done}</span>}
                    {x.id === "files" && project.files_count != null && <span data-files-count className="ml-1.5 text-xs text-muted">{project.files_count}</span>}
                    {x.id === "members" && <span className="ml-1.5 text-xs text-muted">{project.members_count}</span>}
                  </button>
                ))}
              </div>
              <div role="tabpanel" className="pt-4">
                {tab === "objects" && <ProjectObjects project={project} myId={me?.id} />}
                {tab === "tasks" && <ProjectTasks project={project} />}
                {tab === "files" && <Suspense fallback={<p className="py-10 text-center text-sm text-muted">{t("Загрузка…")}</p>}><ProjectFiles project={project} myId={me?.id} /></Suspense>}
                {tab === "members" && <ProjectMembers project={project} myId={me?.id} />}
                {tab === "links" && <ProjectLinks project={project} />}
                {tab === "journal" && <ProjectJournal project={project} />}
              </div>
              {assemblyId && (
                <AssemblyCard key={assemblyId} project={project} assemblyId={assemblyId}
                  onClose={() => navigate({ pathname: `/projects/${id}` })}
                  onCreated={(aid) => navigate({ pathname: `/projects/${id}/assemblies/${aid}` }, { replace: true })} />
              )}
              {taskId && <TaskCard project={project} taskId={taskId} myHandle={me?.handle} onClose={closeTask} />}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
