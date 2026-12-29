import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, Box, Boxes, Eye, Pencil, Plus, X } from "lucide-react";
import { useGetConversationsQuery } from "../../api/repository/ConversationsApi";
import { useAddProjectObjectMutation, flatPages, isLabObject, useGetProjectObjectsInfiniteQuery, useRemoveProjectObjectMutation, useSetProjectObjectAccessMutation, type ObjectAccess, type Project, type ProjectObject } from "../../api/repository/ProjectsApi";
import { useGetCapabilitiesQuery } from "../../api/repository/FemApi";
import { can, errorText, fmtDate } from "../../projects/roles";
import { assemblyRights } from "../../projects/assembly";
import { MorePages, UserDot } from "../../projects/ProjectBits";
import { card, danger, primary, secondary } from "../../projects/styles";
import { t } from "../../i18n/i18n";
import { sameUserId } from "../../utils/userId";

// P2: вкладка «Объекты». Объект — диалог Лаборатории (conversations.id). Включает объект только его автор (9.3);
// остальные участники видят карточку. Работать с чужим объектом можно, если автор открыл «Редактирование» (access = edit).
// P3: в том же списке — сборки (kind = "assembly"); они открываются карточкой сборки /projects/:id/assemblies/:aid.

function PickObject({ project, inProject, onClose }: { project: Project; inProject: Set<string>; onClose: () => void }) {
  const { data, isLoading } = useGetConversationsQuery({ limit: 100, offset: 0 });
  const [add, adding] = useAddProjectObjectMutation();
  const [error, setError] = useState<string | null>(null);
  const sharing = useGetCapabilitiesQuery().data?.features?.project_object_sharing === true;
  const free = (data?.items ?? []).filter((c) => !inProject.has(c.id));

  const pick = async (id: string) => {
    setError(null);
    try {
      await add({ projectId: project.id, objectId: id }).unwrap();
      onClose();
    } catch (err) {
      setError(errorText(err, "Не удалось добавить объект. Попробуйте ещё раз."));
    }
  };

  return (
    <div data-testid="pick-object" className={`${card} mb-4`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">{t("Мои объекты")}</h3>
        <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-panel-3"><X className="h-4 w-4" /></button>
      </div>
      <p className="mb-3 text-xs text-muted">{sharing
        ? t("В проект можно добавить только свои объекты. Сначала участники только смотрят; открыть редактирование можно в списке объектов.")
        : t("В проект можно добавить только свои объекты. Участники увидят название и автора, открыть объект сможет только автор.")}</p>
      {isLoading && <p className="py-4 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {!isLoading && free.length === 0 && <p className="py-2 text-sm text-ink-2">{t("Все ваши объекты уже в проекте или объектов ещё нет.")}</p>}
      <ul className="thin-scroll max-h-72 space-y-1 overflow-y-auto">
        {free.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-panel-2">
            <Box className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />
            <span className="min-w-0 flex-1 truncate text-sm text-ink">{c.title?.trim() || t("Без названия")}</span>
            <span className="hidden text-xs text-muted sm:inline">{c.current_version != null ? `v${c.current_version}` : "—"}</span>
            <button type="button" data-pick={c.id} disabled={adding.isLoading} onClick={() => void pick(c.id)} className={secondary}><Plus className="h-3.5 w-3.5" />{t("Добавить")}</button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function AssemblyRow({ project, object }: { project: Project; object: ProjectObject }) {
  const navigate = useNavigate();
  const title = object.title?.trim() || t("Без названия");
  const missing = object.missing_count ?? 0;
  return (
    <li data-testid="project-object" data-object={object.object_id} data-kind="assembly" className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center`}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
          <Boxes className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="min-w-0 truncate text-[15px] font-medium text-ink">{title}</span>
            <span className="rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink-2">{t("Сборка")}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span data-parts>{t("деталей: {n}", { n: object.parts_count ?? 0 })}</span>
            {missing > 0 && <span data-missing className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning"><AlertTriangle className="h-3 w-3" />{t("недоступно: {n}", { n: missing })}</span>}
            {object.author && <span className="inline-flex items-center gap-1"><UserDot user={object.author} size="sm" />{t("автор @{handle}", { handle: object.author.handle })}</span>}
            <span>{t("создана {date}", { date: fmtDate(object.added_at) })}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <button type="button" data-action="open-assembly" onClick={() => navigate(`/projects/${project.id}/assemblies/${object.object_id}`)} className={secondary}>
          <ArrowUpRight className="h-3.5 w-3.5" />{t("Открыть сборку")}
        </button>
      </div>
    </li>
  );
}

function ObjectRow({ project, object, myId }: { project: Project; object: ProjectObject; myId?: string }) {
  const navigate = useNavigate();
  const rights = can(project.my_role, project.status === "archived");
  const [ask, setAsk] = useState(false);
  const [remove, removing] = useRemoveProjectObjectMutation();
  const [setAccess, saving] = useSetProjectObjectAccessMutation();
  const sharing = useGetCapabilitiesQuery().data?.features?.project_object_sharing === true;
  const [error, setError] = useState<string | null>(null);
  const title = object.title?.trim() || t("Без названия");
  const mine = sameUserId(object.author?.id, myId);

  const access: ObjectAccess = sharing && object.access === "edit" ? "edit" : "view";
  const archived = project.status === "archived";
  // Закрыть доступ автор может всегда, открыть — только в действующем проекте с правом добавлять объекты
  const canChoose = sharing && mine && (rights.addObjects || access === "edit");
  const openLab = () => navigate("/lab", { state: { chatId: object.object_id } });

  const changeAccess = async (next: ObjectAccess) => {
    setError(null);
    try {
      await setAccess({ projectId: project.id, objectId: object.object_id, access: next }).unwrap();
    } catch (err) {
      setError(errorText(err, "Не удалось изменить доступ. Попробуйте ещё раз."));
    }
  };

  const doRemove = async () => {
    try {
      await remove({ projectId: project.id, objectId: object.object_id }).unwrap();
    } catch (err) {
      setError(errorText(err));
      setAsk(false);
    }
  };

  return (
    <li data-testid="project-object" data-object={object.object_id} className={`${card} flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center`}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] text-muted">
          <Box className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-ink">{title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {object.author && <span className="inline-flex items-center gap-1"><UserDot user={object.author} size="sm" />{t("автор @{handle}", { handle: object.author.handle })}</span>}
            <span>{t("добавлен {date}", { date: fmtDate(object.added_at) })}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {canChoose && (
          <span role="group" data-testid="object-access" aria-label={t("Доступ участников к «{title}»", { title })} className="inline-flex rounded-full bg-panel-2 p-0.5 text-xs ring-1 ring-line">
            {([["view", t("Просмотр")], ["edit", t("Редактирование")]] as const).map(([id, label]) => (
              <button key={id} type="button" data-access={id} aria-pressed={access === id} disabled={saving.isLoading || (id === "edit" && !rights.addObjects)}
                onClick={() => access !== id && void changeAccess(id)}
                className={`rounded-full px-2.5 py-1 font-medium transition-colors disabled:cursor-not-allowed ${access === id ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-ink-2 enabled:hover:text-ink disabled:opacity-50"}`}>{label}</button>
            ))}
          </span>
        )}
        {!mine && access === "edit" && rights.editObjects && (
          <span data-can-edit className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs text-accent-text"><Pencil className="h-3.5 w-3.5" />{t("Редактирование")}</span>
        )}
        {mine || (access === "edit" && rights.editObjects) ? (
          <button type="button" data-action="open" onClick={openLab} className={secondary}>
            <ArrowUpRight className="h-3.5 w-3.5" />{t("Открыть в Лаборатории")}
          </button>
        ) : (
          <span data-readonly className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-xs text-muted"><Eye className="h-3.5 w-3.5" />{t("Только чтение")}</span>
        )}
        {rights.removeObject(object, myId) && !ask && (
          <button type="button" data-action="remove-object" onClick={() => setAsk(true)} className={`${secondary} text-danger hover:bg-danger-soft`} aria-label={t("Убрать «{title}» из проекта", { title })}>
            {t("Убрать")}
          </button>
        )}
        {ask && (
          <span role="group" data-testid="remove-object-confirm" className="flex flex-wrap items-center gap-2 text-xs text-ink">
            {t("Убрать из проекта? Сам объект останется у автора.")}
            <button type="button" onClick={() => void doRemove()} disabled={removing.isLoading} className={danger}>{t("Убрать")}</button>
            <button type="button" onClick={() => setAsk(false)} className={secondary}>{t("Отмена")}</button>
          </span>
        )}
      </div>
      {canChoose && access === "edit" && !archived && <p data-access-hint className="text-xs text-muted sm:basis-full">{t("Владелец, архитекторы и инженеры проекта могут менять объект. Генерации и кредиты списываются с того, кто запустил.")}</p>}
      {error && <p role="alert" className="text-sm text-danger sm:basis-full">{error}</p>}
    </li>
  );
}

export default function ProjectObjects({ project, myId }: { project: Project; myId?: string }) {
  const rights = can(project.my_role, project.status === "archived");
  const objects = useGetProjectObjectsInfiniteQuery(project.id);
  const { data, isLoading, isError } = objects;
  const [picking, setPicking] = useState(false);
  const navigate = useNavigate();
  const items = flatPages(data);
  const canAssemble = assemblyRights(project.my_role, project.status === "archived").create;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t("Объекты Лаборатории и сборки из них, над которыми работает проект.")}</p>
        <div className="flex flex-wrap gap-2">
          {canAssemble && <button type="button" data-action="new-assembly" onClick={() => navigate(`/projects/${project.id}/assemblies/new`)} className={`${secondary} px-4 py-2 text-sm`}><Boxes className="h-4 w-4" />{t("Новая сборка")}</button>}
          {rights.addObjects && !picking && <button type="button" data-action="add-object" onClick={() => setPicking(true)} className={primary}><Plus className="h-4 w-4" />{t("Добавить объект")}</button>}
        </div>
      </div>
      {picking && <PickObject project={project} inProject={new Set(items.filter(isLabObject).map((o) => o.object_id))} onClose={() => setPicking(false)} />}
      {isLoading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {isError && <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить объекты проекта.")}</p>}
      {!isLoading && !isError && items.length === 0 && (
        <div data-testid="objects-empty" className={`${card} p-8 text-center text-sm text-ink-2`}>
          {rights.addObjects ? t("В проекте пока нет объектов. Добавьте свой объект здесь или кнопкой «В проект» в «Моих объектах».") : t("В проекте пока нет объектов.")}
        </div>
      )}
      <ul className="space-y-2">
        {items.map((o) => (isLabObject(o) ? <ObjectRow key={o.object_id} project={project} object={o} myId={myId} /> : <AssemblyRow key={o.object_id} project={project} object={o} />))}
      </ul>
      {!isError && <MorePages q={objects} />}
    </div>
  );
}
