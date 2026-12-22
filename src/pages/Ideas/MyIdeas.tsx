import { useEffect } from "react";
import { Bot, ExternalLink, Layers, Lightbulb, LogIn, Milestone, Plus, ServerOff, UserPlus } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { getLocale, t } from "../../i18n/i18n";
import { useGetMyIdeasQuery } from "../../api/repository/IdeasApi";
import { authStore, useAuth } from "../../auth/authStore";
import { IDEA_SECTIONS, IDEA_TYPES, clearIdeasHighlight, getIdeasHighlight, ideaReply, ideasUi, markIdeasSeen, useIdeasSeen } from "../../components/ideas/ideasUi";
import type { Idea, IdeaStatus } from "../../types/apiTypes/IdeaTypes";

const STATUS: Record<IdeaStatus, { label: string; tone: string }> = {
  submitted: { label: "Отправлена", tone: "bg-accent-soft text-accent-text" },
  in_review: { label: "На рассмотрении", tone: "bg-warning-soft text-warning" },
  planned: { label: "Принята в план", tone: "bg-accent-soft text-accent-text" },
  done: { label: "Реализована", tone: "bg-success-soft text-success" },
  rejected: { label: "Отклонена", tone: "bg-danger-soft text-danger" },
  merged: { label: "Объединена", tone: "bg-panel-2 text-ink-2" },
};

const labelOf = (list: { value: string; label: string }[], value: string) => t(list.find((item) => item.value === value)?.label ?? value);

function IdeaAnswer({ idea }: { idea: Idea }) {
  const { text, stage, link } = ideaReply(idea);
  const merged = idea.status === "merged" && idea.merged_into_number;
  if (!text && !merged && !(idea.status === "planned" && stage) && !(idea.status === "done" && link)) return null;
  return (
    <div className="mt-3 space-y-2">
      {merged && (
        <p className="flex items-center gap-1.5 text-sm text-ink-2">
          <Layers className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
          {t("Объединена с №{n}", { n: idea.merged_into_number ?? "" })}
        </p>
      )}
      {(text || (idea.status === "planned" && stage) || (idea.status === "done" && link)) && (
        <div className="rounded-xl bg-card p-3 text-sm text-ink-2 ring-1 ring-line/70">
          {text && (
            <>
              <p className="mb-1 text-xs font-medium text-muted">{t("Ответ платформы")}</p>
              <p className="whitespace-pre-wrap break-words">{text}</p>
            </>
          )}
          {idea.status === "planned" && stage && (
            <p className={`flex flex-wrap items-center gap-x-1.5 ${text ? "mt-2 border-t border-line/70 pt-2" : ""}`}>
              <Milestone className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
              <span className="text-muted">{t("Ориентировочный этап")}:</span>
              <span className="font-medium text-ink">{stage}</span>
            </p>
          )}
          {idea.status === "done" && link && (
            <p className={text ? "mt-2 border-t border-line/70 pt-2" : ""}>
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 break-all font-medium text-accent-text hover:underline">
                <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                {t("Где посмотреть")}
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Гость: вместо ошибки 401 — приглашение войти, как в «Истории активности» (S12). */
function GuestState() {
  return (
    <div data-testid="ideas-guest" className="mt-6 flex flex-col items-center rounded-2xl bg-panel p-6 text-center ring-1 ring-line/70">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><Lightbulb className="h-6 w-6" strokeWidth={1.6} /></span>
      <p className="mt-4 text-lg font-medium text-ink">{t("Войдите, чтобы увидеть свои идеи")}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{t("После входа здесь появятся ваши идеи, их статусы и ответы платформы.")}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => authStore.openDialog("login")} className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
          <LogIn className="h-4 w-4" strokeWidth={1.8} />
          {t("Войти")}
        </button>
        <button type="button" onClick={() => authStore.openDialog("register")} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3">
          <UserPlus className="h-4 w-4" strokeWidth={1.8} />
          {t("Зарегистрироваться")}
        </button>
      </div>
    </div>
  );
}

export default function MyIdeas() {
  const { token } = useAuth();
  const guest = !token;
  const { data, isLoading, isFetching, isError, error, refetch } = useGetMyIdeasQuery(undefined, { skip: guest });
  const ideas = data?.items ?? [];
  const status = (error as FetchBaseQueryError | undefined)?.status;
  const notConnected = isError && (status === 404 || status === 405 || status === 501);
  useIdeasSeen();
  const highlight = getIdeasHighlight(ideas);
  const orderedIdeas = [...ideas].sort((a, b) => Number(highlight.has(b.id)) - Number(highlight.has(a.id)));

  // Сначала показываем обновления; при ошибке или незавершённом запросе точку не гасим.
  useEffect(() => {
    if (data && !isFetching && !isError) markIdeasSeen(data.items);
  }, [data, isFetching, isError]);
  useEffect(() => clearIdeasHighlight, []);

  return (
    <Layout
      liftContent={false}
      actions={
        <button type="button" onClick={ideasUi.open} className="hidden items-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active sm:flex">
          <Plus className="h-4 w-4" strokeWidth={2} />
          {t("Предложить идею")}
        </button>
      }
    >
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h1 className={ACCOUNT_H1}>{t("Мои идеи")}</h1>
          <p className={ACCOUNT_INTRO}>{t("Ваши идеи и идеи ваших ИИ-агентов, их статусы и ответы платформы.")}</p>

          {guest && <GuestState />}

          {isLoading && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}

          {notConnected && (
            <div role="status" className="mt-6 flex items-start gap-3 rounded-2xl bg-accent-soft p-4 text-sm text-ink ring-1 ring-accent/20">
              <ServerOff className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
              <div>
                <p className="font-medium">{t("Сервис идей пока не подключён на сервере")}</p>
                <p className="mt-1 text-ink-2">{t("Интерфейс готов по ТЗ. Идеи начнут сохраняться, когда сервер начнёт поддерживать ручки /ideas.")}</p>
              </div>
            </div>
          )}

          {isError && !notConnected && (
            <p role="alert" className="mt-6 text-sm text-danger">
              {t("Не удалось загрузить идеи.")}{" "}
              <button type="button" onClick={() => refetch()} className="underline">{t("Повторить")}</button>
            </p>
          )}

          {!guest && !isLoading && !isError && ideas.length === 0 && (
            <div className="mt-10 flex flex-col items-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2">
                <Lightbulb className="h-6 w-6" strokeWidth={1.6} />
              </span>
              <p className="mt-4 text-lg font-medium text-ink">{t("Идей пока нет")}</p>
              <p className="mt-1 max-w-sm text-sm text-muted">{t("Нажмите на лампочку в шапке любого раздела, чтобы предложить идею.")}</p>
            </div>
          )}

          {ideas.length > 0 && (
            <ul className="mt-6 space-y-3">
              {orderedIdeas.map((idea) => (
                <li key={idea.id} className={`rounded-2xl bg-panel p-4 ring-1 ${highlight.has(idea.id) ? "ring-accent/60" : "ring-line/70"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 text-[15px] font-medium text-ink">
                      <span className="mr-1.5 text-muted">№{idea.number ?? idea.id}</span>
                      {idea.title}
                    </p>
                    <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {highlight.has(idea.id) && (
                      <span className="rounded-full bg-danger-strong px-2 py-0.5 text-xs font-medium text-white">{highlight.get(idea.id) === "reply" ? t("Новый ответ") : t("Новый статус")}</span>
                    )}
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS[idea.status]?.tone ?? "bg-panel-2 text-ink-2"}`}>
                      {STATUS[idea.status] ? t(STATUS[idea.status].label) : idea.status}
                    </span>
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <span>{labelOf(IDEA_SECTIONS, idea.section)}</span>·<span>{labelOf(IDEA_TYPES, idea.type)}</span>·
                    <span>{new Date(idea.created_at).toLocaleDateString(getLocale())}</span>
                    {idea.submitted_by_agent && <span className="inline-flex min-w-0 max-w-full items-start gap-1"><Bot className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">{t("отправлена агентом")}{idea.agent_name ? ` · ${idea.agent_name}` : ""}</span></span>}
                  </p>
                  <IdeaAnswer idea={idea} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </Layout>
  );
}
