import { FullscreenImage } from "../../components/Fullscreen";
import { Suspense, useEffect, useState } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { useParams } from "react-router-dom";
import { AlertTriangle, Archive, Box, CalendarDays, CheckCircle2, Clock, Eye, Flag, Link2Off, Loader2, RefreshCw, X } from "lucide-react";
import Layout from "../../components/Layout";
import Seo from "../../seo/Seo";
import { API_BASE_URL } from "../../api/baseApi";
import { useGetPublicProjectQuery, type PublicProject } from "../../api/repository/ProjectsApi";
import { detailCode, fmtDate, fmtDateTime, fmtTerm, httpStatus, termProgress } from "../../projects/roles";
import { TASK_TONE, taskStatusLabel } from "../../projects/links";
import { TermBar } from "../../projects/ProjectBits";
import { card, list, primary, secondary } from "../../projects/styles";
import { useTheme } from "../../theme/theme";
import { brandName, t } from "../../i18n/i18n";
import { metrikaRunning } from "../../analytics/metrika";

// P5 (ТЗ 9.6.10): проект по внешней ссылке zapusk.io/p/{token} — только просмотр, без входа.
// GET /public/projects/{token}; превью объектов — облегчённая сетка …/objects/{id}/preview-mesh (STL и STEP не отдаются).
// Страница закрыта от индексации (robots=noindex), Referer с токеном наружу не уходит. Ошибки: 404 link_not_found,
// 410 link_expired / link_revoked, 429 rate_limited (retry_after_s).

const InlineStlViewer = lazyChunk(() => import("../../viewer/InlineStlViewer"));

type Obj = NonNullable<PublicProject["objects"]>[number];
const meshUrl = (token: string, o: Obj) =>
  `${API_BASE_URL}/public/projects/${encodeURIComponent(token)}/objects/${encodeURIComponent(o.object_id)}/preview-mesh?part=${o.preview.main ? "main" : "tna"}`;
const hasPreview = (o: Obj) => o.preview.main || o.preview.tna;

/** Ссылка с токеном не должна уходить в Referer внешних ресурсов. Тег обычно уже есть (dist/p.html или
 *  installPrivateLinkMeta в main.tsx) — тогда не дублируем его, а только проверяем значение */
function useNoReferrer() {
  useEffect(() => {
    const existing = document.head.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    if (existing) {
      const prev = existing.content;
      existing.content = "no-referrer";
      return () => { existing.content = prev; };
    }
    const el = document.createElement("meta");
    el.name = "referrer";
    el.content = "no-referrer";
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}

/** Миниатюра из публичной облегчённой сетки: без входа и без IndexedDB (ссылку могут отозвать) */
function PublicThumb({ url, title }: { url: string; title: string }) {
  const theme = useTheme();
  const [state, setState] = useState<{ key: string; src?: string; failed?: boolean } | null>(null);
  const key = `${url}:${theme}`;
  useEffect(() => {
    let alive = true;
    let src: string | null = null;
    (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`mesh ${res.status}`);
      const data = await res.arrayBuffer();
      const { renderThumbnail } = await import("../../viewer/stlScene");
      const blob = await renderThumbnail(data, 480, 300);
      src = URL.createObjectURL(blob);
      if (alive) setState({ key, src });
    })().catch(() => alive && setState({ key, failed: true }));
    return () => {
      alive = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [url, key]);
  const current = state?.key === key ? state : null;
  if (current?.src) return <FullscreenImage className="h-full w-full"><img src={current.src} alt={title} className="h-full w-full object-contain p-2" draggable={false} /></FullscreenImage>;
  if (current?.failed) return (
    <span role="img" aria-label={t("Превью недоступно")} className="flex flex-col items-center gap-2 text-subtle">
      <Box className="h-10 w-10" strokeWidth={1.2} /><span className="text-xs">{t("Превью недоступно")}</span>
    </span>
  );
  return <Box aria-hidden className="h-12 w-12 animate-pulse text-subtle" strokeWidth={1.2} />;
}

function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const status = httpStatus(error);
  const code = detailCode(error);
  const retryAfter = (error as { data?: { detail?: { retry_after_s?: number } } })?.data?.detail?.retry_after_s;
  const [wait, setWait] = useState(status === 429 ? Math.max(1, Math.ceil(retryAfter ?? 30)) : 0);
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  let icon = <AlertTriangle className="h-6 w-6" strokeWidth={1.6} />;
  let title = t("Не удалось открыть проект");
  let text = t("Проверьте подключение к интернету и попробуйте ещё раз.");
  let retry = true;
  if (status === 404) {
    icon = <Link2Off className="h-6 w-6" strokeWidth={1.6} />;
    title = t("Ссылка не найдена");
    text = t("Проверьте адрес целиком или попросите у владельца проекта новую ссылку.");
    retry = false;
  } else if (status === 410) {
    icon = code === "link_revoked" ? <Link2Off className="h-6 w-6" strokeWidth={1.6} /> : <Clock className="h-6 w-6" strokeWidth={1.6} />;
    title = code === "link_revoked" ? t("Ссылка отозвана") : t("Срок ссылки истёк");
    text = code === "link_revoked" ? t("Владелец проекта закрыл доступ по этой ссылке. Если проект ещё нужен, попросите новую.") : t("Ссылка больше не действует. Попросите у владельца проекта новую.");
    retry = false;
  } else if (status === 429) {
    icon = <Clock className="h-6 w-6" strokeWidth={1.6} />;
    title = t("Слишком много запросов");
    text = t("Страницу открывали слишком часто. Подождите немного и обновите её.");
  }
  return (
    <div role="alert" data-testid="public-error" data-status={String(status ?? "")} data-code={code ?? ""} className={`${card} mx-auto flex max-w-md flex-col items-center p-6 text-center sm:p-8`}>
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-3 text-ink-2">{icon}</span>
      <h1 className="mb-2 text-xl font-medium tracking-tight text-ink">{title}</h1>
      <p className="text-sm leading-relaxed text-ink-2">{text}</p>
      {retry && (
        <button type="button" data-action="retry" onClick={onRetry} disabled={wait > 0} className={`${primary} mt-5`}>
          <RefreshCw className="h-4 w-4" />{wait > 0 ? t("Обновить через {n} с", { n: wait }) : t("Обновить")}
        </button>
      )}
    </div>
  );
}

function Progress({ p }: { p: PublicProject["progress"] }) {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <div data-testid="public-progress" className="min-w-0">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-ink-2">
        <span className="font-medium text-ink">{t("Готово {done} из {total}", { done: p.done, total: p.total })}</span>
        {p.overdue > 0 && <span className="text-danger">{t("просрочено: {n}", { n: p.overdue })}</span>}
      </p>
      <div className="mt-1.5"><TermBar value={pct} /></div>
    </div>
  );
}

function Milestones({ items }: { items: NonNullable<PublicProject["milestones"]> }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="pp-ms" className="mt-5">
      <h2 id="pp-ms" className="mb-2 text-base font-medium text-ink">{t("Этапы")}</h2>
      <ol data-testid="public-milestones" className={`${list} divide-y divide-line`}>
        {items.map((m, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
            {m.status === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden /> : <Flag className={`h-4 w-4 shrink-0 ${m.overdue ? "text-danger" : "text-muted"}`} aria-hidden />}
            <span className="min-w-0 flex-1 basis-48 text-sm font-medium text-ink [overflow-wrap:anywhere]">{m.title}</span>
            <span className="text-xs text-ink-2">{t("задач {done} из {total}", { done: m.tasks_done, total: m.tasks_total })}</span>
            {m.due_on && <span className={`text-xs ${m.overdue ? "font-medium text-danger" : "text-muted"}`}>{m.overdue ? t("просрочен, срок {date}", { date: fmtDate(m.due_on) }) : t("до {date}", { date: fmtDate(m.due_on) })}</span>}
            {m.status === "done" && <span className="text-xs text-success">{t("завершён")}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tasks({ items }: { items: NonNullable<PublicProject["tasks"]> }) {
  return (
    <section aria-labelledby="pp-tasks" className="mt-5">
      <h2 id="pp-tasks" className="mb-2 text-base font-medium text-ink">{t("Задачи")} <span className="text-sm font-normal text-muted">{items.length}</span></h2>
      {items.length === 0 ? <div className={`${card} p-6 text-center text-sm text-ink-2`}>{t("Задач пока нет.")}</div> : (
        <ul data-testid="public-tasks" className={`${list} divide-y divide-line`}>
          {items.map((task) => (
            <li key={task.number} data-task={task.number} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3">
              <span className="w-10 shrink-0 pt-px font-mono text-xs text-muted">#{task.number}</span>
              <div className="min-w-0 flex-1 basis-48">
                <p className="text-sm text-ink [overflow-wrap:anywhere]">{task.title}</p>
                {task.milestone_title && <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{task.milestone_title}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {task.due_at && <span className={`text-xs ${task.overdue ? "font-medium text-danger" : "text-muted"}`}>{task.overdue ? t("просрочена, срок {date}", { date: fmtDateTime(task.due_at) }) : t("до {date}", { date: fmtDateTime(task.due_at) })}</span>}
                <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TASK_TONE[task.status] ?? TASK_TONE.new}`}>{taskStatusLabel(task.status)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Objects({ token, items }: { token: string; items: NonNullable<PublicProject["objects"]> }) {
  const [open, setOpen] = useState<Obj | null>(null);
  return (
    <section aria-labelledby="pp-obj" className="mt-5">
      <h2 id="pp-obj" className="mb-2 text-base font-medium text-ink">{t("Объекты")} <span className="text-sm font-normal text-muted">{items.length}</span></h2>
      {open && (
        <div data-testid="public-viewer" className="mb-3">
          <div className="mb-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{open.title || t("Без названия")}</p>
            <button type="button" data-action="close-viewer" onClick={() => setOpen(null)} className={secondary}><X className="h-3.5 w-3.5" />{t("Закрыть")}</button>
          </div>
          <Suspense fallback={<div className={`${card} flex h-64 items-center justify-center`}><Loader2 className="h-6 w-6 animate-spin text-muted" /></div>}>
            <InlineStlViewer key={open.object_id} url={meshUrl(token, open)} label={t("3D-превью: {title}", { title: open.title || t("Без названия") })} note={t("Облегчённая сетка, только просмотр")} />
          </Suspense>
        </div>
      )}
      {items.length === 0 ? <div className={`${card} p-6 text-center text-sm text-ink-2`}>{t("Объектов пока нет.")}</div> : (
        <ul data-testid="public-objects" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((o) => {
            const name = o.title || t("Без названия");
            return (
              <li key={o.object_id} data-object={o.object_id} className={`${list} flex flex-col`}>
                <div className="flex aspect-[16/10] items-center justify-center rounded-t-2xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]">
                  {hasPreview(o) ? <PublicThumb url={meshUrl(token, o)} title={name} /> : (
                    <span role="img" aria-label={t("Превью недоступно")} className="flex flex-col items-center gap-2 text-subtle"><Box className="h-10 w-10" strokeWidth={1.2} /><span className="text-xs">{t("Превью недоступно")}</span></span>
                  )}
                </div>
                <div className="flex flex-1 flex-wrap items-center gap-2 border-t border-line px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{name}</p>
                    {o.version != null && <p className="text-xs text-muted">{t("версия {n}", { n: o.version })}</p>}
                  </div>
                  {hasPreview(o) && (
                    <button type="button" data-action="open-3d" aria-pressed={open?.object_id === o.object_id} onClick={() => setOpen(o)} className={secondary}>
                      <Eye className="h-3.5 w-3.5" />{t("3D")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** P5: если Метрика уже загружена (переход внутри SPA), документ перезагружается (MetrikaRouteTracker) —
 * до этого проект не запрашиваем и не рисуем, чтобы Вебвизор его не записал */
export default function PublicProjectPage() {
  if (metrikaRunning()) return null;
  return <PublicProjectView />;
}

function PublicProjectView() {
  const { token = "" } = useParams();
  useNoReferrer();
  const { data: project, isLoading, error, refetch, isFetching } = useGetPublicProjectQuery(token, { skip: !token, refetchOnMountOrArgChange: true });
  const term = project ? fmtTerm(project.starts_on, project.ends_on) : "";
  const timeProgress = project ? termProgress(project.starts_on, project.ends_on) : null;
  const pageTitle = project ? `${project.title} — ${brandName()}` : `${t("Проект по ссылке")} — ${brandName()}`;

  return (
    <Layout title={project?.title ?? t("Проект по ссылке")}>
      <Seo title={pageTitle} description={t("Проект на платформе ЗАПУСК — только просмотр.")} noindex />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-4xl pt-4">
          {isLoading && <p className="py-10 text-center text-sm text-muted">{t("Загрузка…")}</p>}
          {error && !isFetching && <ErrorState error={error} onRetry={() => void refetch()} />}
          {project && !error && (
            <>
              <p data-testid="public-readonly" className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent-text">
                <Eye className="h-3.5 w-3.5" aria-hidden />{t("Только просмотр · ссылка действует до {date}", { date: fmtDate(project.link_expires_at) })}
              </p>
              <section data-testid="public-header" className={`${card} sm:p-6`}>
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <h1 className="min-w-0 flex-1 basis-64 text-xl font-medium tracking-tight text-ink [overflow-wrap:anywhere] sm:text-[26px]">{project.title}</h1>
                  {project.status === "archived" && <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning"><Archive className="h-3.5 w-3.5" />{t("В архиве")}</span>}
                </div>
                {project.description && <p data-testid="public-description" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{project.description}</p>}
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted">{t("Владелец")}</dt>
                    <dd data-testid="public-owner" className="mt-1 truncate font-medium text-ink">@{project.owner.handle}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted">{t("Сроки")}</dt>
                    <dd className="mt-1 space-y-1.5">
                      <span className="flex items-center gap-1.5 text-ink-2"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.8} />{term || t("не заданы")}</span>
                      {timeProgress != null && <TermBar value={timeProgress} />}
                    </dd>
                  </div>
                  {project.tasks !== null && (
                    <div className="min-w-0">
                      <dt className="text-xs text-muted">{t("Задачи")}</dt>
                      <dd className="mt-1"><Progress p={project.progress} /></dd>
                    </div>
                  )}
                </dl>
              </section>
              {project.milestones && <Milestones items={project.milestones} />}
              {project.tasks && <Tasks items={project.tasks} />}
              {project.objects && <Objects token={token} items={project.objects} />}
              <p className="mt-6 text-center text-xs text-muted">{t("Это страница только для просмотра. Скачать файлы по ссылке нельзя.")}</p>
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
