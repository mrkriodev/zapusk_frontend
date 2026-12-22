import { Link, useSearchParams } from "react-router-dom";
import { Archive, Box, CalendarDays, FolderKanban, LogIn, Plus, Users } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { flatPages, useListWorkProjectsInfiniteQuery, type Project, type ProjectScope } from "../../api/repository/ProjectsApi";
import { fmtTerm, termProgress } from "../../projects/roles";
import { MorePages, RoleBadge, TermBar, UserDot } from "../../projects/ProjectBits";
import { card, primary } from "../../projects/styles";
import { t } from "../../i18n/i18n";
import { sameUserId } from "../../utils/userId";

// P2 (ТЗ 9.6.3): «Мои проекты» (/projects) и «Где я участник» (/projects?tab=member)

const TABS: { scope: Exclude<ProjectScope, "all">; label: string }[] = [
  { scope: "mine", label: "Мои проекты" },
  { scope: "member", label: "Где я участник" },
];

/** hideOwner: в «Моих проектах» свой @id у своего проекта не показываем — роль «Владелец» и так на карточке (замечание дизайнера 22.12) */
function ProjectCard({ project, hideOwner = false }: { project: Project; hideOwner?: boolean }) {
  const term = fmtTerm(project.starts_on, project.ends_on);
  const progress = termProgress(project.starts_on, project.ends_on);
  return (
    <Link to={`/projects/${encodeURIComponent(project.id)}`} data-testid="project-card" data-project={project.id}
      className={`${card} group flex min-w-0 flex-col gap-3 transition-shadow hover:shadow-[0_8px_24px_rgb(0_0_0/0.06)] focus-visible:outline-2 focus-visible:outline-accent`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
          <FolderKanban className="h-5 w-5" strokeWidth={1.6} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-medium text-ink group-hover:text-accent-text">{project.title}</h3>
          {!hideOwner && (
            <p data-testid="project-card-owner" className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
              <UserDot user={project.owner} size="sm" />
              <span className="truncate">@{project.owner.handle}</span>
            </p>
          )}
        </div>
        <RoleBadge role={project.my_role} />
      </div>
      {project.description && <p className="line-clamp-2 text-sm leading-relaxed text-ink-2">{project.description}</p>}
      <div className="mt-auto space-y-2">
        {term && (
          <p className="flex items-center gap-1.5 text-xs text-muted"><CalendarDays className="h-3.5 w-3.5" strokeWidth={1.8} />{term}</p>
        )}
        {progress != null && <TermBar value={progress} />}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" strokeWidth={1.8} />{t("Участников: {n}", { n: project.members_count })}</span>
          <span className="inline-flex items-center gap-1"><Box className="h-3.5 w-3.5" strokeWidth={1.8} />{t("Объектов: {n}", { n: project.objects_count })}</span>
          {project.status === "archived" && <span className="inline-flex items-center gap-1 text-warning"><Archive className="h-3.5 w-3.5" strokeWidth={1.8} />{t("В архиве")}</span>}
        </p>
      </div>
    </Link>
  );
}

export default function ProjectsList() {
  const { token, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const scope: Exclude<ProjectScope, "all"> = params.get("tab") === "member" ? "member" : "mine";
  // по курсору: сначала все активные, после них — архивные (с пометкой «В архиве»)
  const active = useListWorkProjectsInfiniteQuery({ scope, status: "active" }, { skip: !token });
  const archived = useListWorkProjectsInfiniteQuery({ scope, status: "archived" }, { skip: !token || active.isLoading || active.hasNextPage });
  const items = [...flatPages(active.data), ...(active.hasNextPage ? [] : flatPages(archived.data))];
  const isLoading = active.isLoading || (!active.hasNextPage && archived.isLoading);
  const isError = active.isError || archived.isError;
  const refetch = () => { void active.refetch(); if (archived.isError) void archived.refetch(); };
  const more = active.hasNextPage ? active : archived;

  return (
    <Layout title={t("Проекты")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-5xl pt-4">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-medium tracking-tight text-ink sm:text-[28px]">{t("Проекты")}</h1>
              <p className="mt-1 text-sm text-muted">{t("Общая работа над объектами: участники с ролями, сроки и журнал действий.")}</p>
            </div>
            {token && <Link to="/projects/new" data-testid="project-create" className={primary}><Plus className="h-4 w-4" />{t("Создать проект")}</Link>}
          </div>

          {!token ? (
            <div data-testid="projects-guest" className={`${card} flex flex-col items-center p-8 text-center`}>
              <p className="text-sm text-ink-2">{t("Проекты доступны после входа.")}</p>
              <button type="button" onClick={() => authStore.openDialog("login")} className={`${primary} mt-4`}><LogIn className="h-4 w-4" />{t("Войти")}</button>
            </div>
          ) : (
            <>
              <div role="tablist" aria-label={t("Проекты")} className="mb-4 inline-flex rounded-full bg-panel-2 p-1">
                {TABS.map((tab) => (
                  <button key={tab.scope} type="button" role="tab" aria-selected={scope === tab.scope} data-tab={tab.scope}
                    onClick={() => setParams(tab.scope === "mine" ? {} : { tab: "member" })}
                    className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${scope === tab.scope ? "bg-card text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
                    {t(tab.label)}
                  </button>
                ))}
              </div>

              {isLoading && <p className="py-10 text-center text-sm text-muted">{t("Загрузка…")}</p>}
              {isError && (
                <div role="alert" className={`${card} text-sm text-danger`}>
                  {t("Не удалось загрузить проекты.")} <button type="button" onClick={() => void refetch()} className="font-medium underline">{t("Повторить")}</button>
                </div>
              )}
              {!isLoading && !isError && items.length === 0 && (
                <div data-testid="projects-empty" className={`${card} flex flex-col items-center p-8 text-center`}>
                  <FolderKanban className="mb-3 h-8 w-8 text-subtle" strokeWidth={1.4} />
                  <p className="max-w-sm text-sm text-ink-2">
                    {scope === "mine" ? t("У вас пока нет проектов. Создайте проект и пригласите коллег по @id или почте.") : t("Вас пока не приглашали в чужие проекты.")}
                  </p>
                  {scope === "mine" && <Link to="/projects/new" className={`${primary} mt-4`}><Plus className="h-4 w-4" />{t("Создать проект")}</Link>}
                </div>
              )}
              {items.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((project) => <ProjectCard key={project.id} project={project}
                    hideOwner={scope === "mine" && (project.my_role === "owner" || sameUserId(project.owner.id, user?.id))} />)}
                </div>
              )}
              {!isError && <MorePages q={more} />}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
