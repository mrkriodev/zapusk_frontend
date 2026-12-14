import { useState } from "react";
import { Link } from "react-router-dom";
import { Archive, Box, FolderKanban, X } from "lucide-react";
import { useGetMyProjectObjectsQuery, useRemoveProjectObjectMutation, type MyProjectObject } from "../api/repository/ProjectsApi";
import { errorText, fmtDate } from "./roles";
import { card, danger, secondary } from "./styles";
import { t } from "../i18n/i18n";

// P2: «Мои объекты в проектах» (контракт P1 v2, f33efe3). Где лежат мои объекты, в том числе в проектах,
// где я уже не участник или проект в архиве. Отозвать согласие (9.3) автор может всегда: DELETE без членства.

function Row({ item }: { item: MyProjectObject }) {
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remove, { isLoading }] = useRemoveProjectObjectMutation();
  const archived = item.project.status === "archived";
  const title = item.title?.trim() || t("Без названия");

  const withdraw = async () => {
    setError(null);
    try {
      await remove({ projectId: item.project.id, objectId: item.object_id }).unwrap();
    } catch (err) {
      setError(errorText(err, "Не удалось убрать объект из проекта. Попробуйте ещё раз."));
      setAsk(false);
    }
  };

  return (
    <li data-testid="my-project-object" data-object={item.object_id} data-project={item.project.id} data-member={item.member ? "1" : "0"}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-panel-2 text-muted"><Box className="h-4 w-4" strokeWidth={1.6} /></span>
      <div className="min-w-[12rem] flex-1">
        <p className="truncate text-sm font-medium text-ink">{title}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <span className="inline-flex min-w-0 items-start gap-1.5">
            <FolderKanban className="mt-px h-3.5 w-3.5 shrink-0" />
            {item.member
              ? <Link to={`/projects/${item.project.id}`} className="text-accent-text [overflow-wrap:anywhere] hover:underline">{item.project.title}</Link>
              : <span className="[overflow-wrap:anywhere]">{item.project.title}</span>}
          </span>
          <span>· {t("добавлен {date}", { date: fmtDate(item.added_at) })}</span>
        </p>
        <p className="mt-1 flex flex-wrap gap-1.5">
          {archived && <span className="inline-flex items-center gap-1 rounded-full bg-panel-3 px-2 py-0.5 text-[11px] text-ink-2"><Archive className="h-3 w-3" />{t("В архиве")}</span>}
          {!item.member && <span data-not-member className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] text-warning">{t("Вы больше не участник")}</span>}
        </p>
      </div>
      {!ask && (
        <button type="button" data-action="withdraw" onClick={() => setAsk(true)} className={secondary}
          aria-label={t("Убрать «{title}» из проекта «{project}»", { title, project: item.project.title })}>
          <X className="h-3.5 w-3.5" />{t("Убрать из проекта")}
        </button>
      )}
      {ask && (
        <span role="group" data-testid="withdraw-confirm" className="flex basis-full flex-wrap items-center gap-2 rounded-2xl bg-danger-soft px-3 py-2 text-xs text-ink">
          <span className="min-w-0 flex-1 basis-48">{t("Убрать «{title}» из проекта «{project}»? Участники перестанут его видеть, сам объект останется у вас.", { title, project: item.project.title })}</span>
          <button type="button" onClick={() => void withdraw()} disabled={isLoading} className={danger}>{t("Убрать")}</button>
          <button type="button" onClick={() => setAsk(false)} className={secondary}>{t("Отмена")}</button>
        </span>
      )}
      {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
    </li>
  );
}

/** Блок в «Моих объектах». Пока объектов в проектах нет — не показывается. */
export default function MyProjectObjects() {
  const { data, isError, refetch } = useGetMyProjectObjectsQuery();
  const items = data?.items ?? [];
  if (!isError && items.length === 0) return null;
  return (
    <section data-testid="my-project-objects" className="mt-10">
      <h2 className="mb-1 text-lg font-medium tracking-tight text-ink sm:text-xl">{t("Мои объекты в проектах")}</h2>
      <p className="mb-4 text-sm text-muted">{t("Здесь видно, в каких проектах лежат ваши объекты. Убрать свой объект из проекта можно всегда, даже если вы уже не участник или проект в архиве.")}</p>
      {isError ? (
        <div role="alert" className="flex items-center gap-3 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
          {t("Не удалось загрузить объекты в проектах.")}
          <button type="button" onClick={() => void refetch()} className="rounded-full bg-card px-3 py-1 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
        </div>
      ) : (
        <ul className={`${card} divide-y divide-line p-1`}>
          {items.map((item) => <Row key={`${item.project.id}:${item.object_id}`} item={item} />)}
        </ul>
      )}
    </section>
  );
}
