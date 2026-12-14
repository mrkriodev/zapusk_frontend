import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FolderKanban, FolderPlus, Plus } from "lucide-react";
import { useAddProjectObjectMutation, flatPages, useListWorkProjectsInfiniteQuery, type Project } from "../api/repository/ProjectsApi";
import type { Conversation } from "../types/apiTypes/ConversationTypes";
import { can, errorText, roleLabel } from "./roles";
import { primary } from "./styles";
import { MorePages } from "./ProjectBits";
import { t } from "../i18n/i18n";

/** «В проект» на карточке объекта (9.6.3). Кнопка есть только в «Моих объектах» — там объекты, автор которых я (9.3: включает
 *  объект только автор). В списке — проекты, где моя роль позволяет включать объекты (owner, architect, engineer), не в архиве. */
export default function AddToProjectModal({ object, onClose }: { object: Pick<Conversation, "id" | "title">; onClose: () => void }) {
  // только активные: в архив объекты не добавляют; по курсору — «Показать ещё» внизу списка
  const all = useListWorkProjectsInfiniteQuery({ scope: "all", status: "active" });
  const [add, { isLoading }] = useAddProjectObjectMutation();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Project | null>(null);
  const title = object.title?.trim() || t("Без названия");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !isLoading) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isLoading, onClose]);

  const projects = flatPages(all.data).filter((p) => p.kind !== "chat" && can(p.my_role, p.status === "archived").addObjects);
  const loading = all.isLoading;

  const submit = async () => {
    const project = projects.find((p) => p.id === picked);
    if (!project) return;
    setError(null);
    try {
      await add({ projectId: project.id, objectId: object.id }).unwrap();
      setDone(project);
    } catch (e) {
      setError(errorText(e, "Не удалось добавить объект. Попробуйте ещё раз."));
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/35" onClick={isLoading ? undefined : onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="to-project-title" data-testid="to-project-modal" className="relative flex max-h-[85vh] w-full flex-col rounded-t-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:max-w-md sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft">
          <FolderPlus className="h-5 w-5 text-accent-text" strokeWidth={1.8} />
        </div>
        <h2 id="to-project-title" className="mb-1 text-xl font-medium tracking-tight text-ink">{t("Добавить в проект")}</h2>
        <p className="mb-4 truncate text-sm text-muted">{t("Объект «{title}»", { title })}</p>

        {done ? (
          <div role="status" className="flex flex-col gap-4">
            <p className="flex items-start gap-2 rounded-xl bg-success-soft p-3 text-sm text-ink">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {t("Объект добавлен в проект «{project}».", { project: done.title })}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink hover:bg-panel-3">{t("Закрыть")}</button>
              <Link to={`/projects/${encodeURIComponent(done.id)}`} className={`${primary} flex-1 py-3`}>{t("Открыть проект")}</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="thin-scroll -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {loading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>}
              {!loading && projects.length === 0 && (
                <div className="rounded-2xl bg-panel p-5 text-center text-sm text-ink-2">
                  <p>{t("Нет проектов, куда можно добавить объект. Создайте свой проект или попросите владельца выдать роль инженера.")}</p>
                  <Link to="/projects/new" onClick={onClose} className={`${primary} mt-4`}><Plus className="h-4 w-4" />{t("Создать проект")}</Link>
                </div>
              )}
              <ul className="space-y-1.5" role="radiogroup" aria-label={t("Проект")}>
                {projects.map((p) => (
                  <li key={p.id}>
                    <label data-testid="to-project-option" data-project={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 transition-colors ${picked === p.id ? "bg-accent-soft ring-accent" : "bg-panel ring-line/70 hover:bg-panel-2"}`}>
                      <input type="radio" name="project" value={p.id} checked={picked === p.id} onChange={() => setPicked(p.id)} className="sr-only" />
                      <FolderKanban className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.6} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{p.title}</span>
                        <span className="block text-xs text-muted">{roleLabel(p.my_role)} · @{p.owner.handle}</span>
                      </span>
                      {picked === p.id && <Check className="h-4 w-4 shrink-0 text-accent-text" />}
                    </label>
                  </li>
                ))}
              </ul>
              <MorePages q={all} />
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={onClose} disabled={isLoading} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink hover:bg-panel-3 disabled:opacity-60">{t("Отмена")}</button>
              <button type="button" onClick={() => void submit()} disabled={!picked || isLoading} className={`${primary} flex-1 py-3`}>{isLoading ? t("Добавление…") : t("Добавить")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
