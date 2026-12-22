import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Download, FileText, Hand, Layers, Lock, MailCheck, MailX, Paperclip, Trash2, Undo2 } from "lucide-react";
import { ApiError, api, apiBlob, apiPath, downloadFile } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import { canAccess } from "../roles";
import type { IdeaDetail, IdeaEvent, IdeaList, IdeaRef, IdeaTemplate } from "../types";
import { fmtDateTime } from "../format";
import { IDEA_SECTION, IDEA_STATUS, IDEA_TYPE, LANG_NAME, actorName, viaAgent, canBeMergeTarget, canHandleIdeas, canMerge, fmtSize, personId, personName, refreshIdeaCounts, titleRepeatsDescription } from "../ideas";
import BackLink from "../components/BackLink";
import ReasonModal from "../components/ReasonModal";
import DeleteIdeaModal from "../components/DeleteIdeaModal";
import { t, tf } from "../i18n";
import { Badge, Button, Card, ErrorBox, PageHeader, Spinner, inputCls } from "../components/ui";
import { IdeaStatusBadge, ReplyTimer } from "./Ideas";
import DecisionPanel from "./ideas/DecisionPanel";
import TriagePanel, { AgentLabel, type ReplyDraft } from "./ideas/TriagePanel";

const CONTEXT_LABEL: Record<string, string> = {
  path: "Страница",
  url: "Адрес",
  page: "Страница",
  title: "Заголовок страницы",
  section: "Раздел",
  object_id: "Объект",
  conversation_id: "Объект",
  listing_id: "Модель",
  lang: "Язык интерфейса",
  theme: "Тема",
  viewport: "Экран",
  user_agent: "Браузер",
  ui_version: "Версия интерфейса",
};

function ContextList({ ctx }: { ctx: Record<string, unknown> | null }) {
  const entries = Object.entries(ctx ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!entries.length) return <p className="text-sm text-muted">Контекст не передан</p>;
  return (
    <dl className="space-y-2 text-sm">
      {entries.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{CONTEXT_LABEL[k] ?? k}</dt>
          <dd className="mt-0.5 break-words font-mono text-[13px] text-ink">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Attachment({ idea }: { idea: IdeaDetail }) {
  const a = idea.attachment;
  const path = a?.url ? apiPath(a.url) : `/admin/ideas/${encodeURIComponent(idea.id)}/attachment`;
  const isImage = !!a && (a.is_image ?? /^image\/(png|jpe?g|webp)$/.test(a.mime));
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isImage || !open) return;
    let url: string | null = null;
    let alive = true;
    apiBlob(path)
      .then(({ blob }) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [isImage, open, path]);

  if (!a) return <p className="text-sm text-muted">Без вложения</p>;
  const name = a.name || (isImage ? "изображение" : "файл");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {isImage ? <Paperclip className="h-4 w-4 text-muted" /> : <FileText className="h-4 w-4 text-muted" />}
        <span className="min-w-0 [overflow-wrap:anywhere] text-ink">{name}</span>
        <span className="text-xs text-muted">{fmtSize(a.size)}</span>
      </div>
      {isImage && !open && (
        <Button size="sm" onClick={() => setOpen(true)}>Показать изображение</Button>
      )}
      {isImage && open && !src && !error && <Spinner label="Загрузка изображения…" />}
      {src && <img src={src} alt={`Вложение к идее №${idea.number}`} className="max-h-[420px] max-w-full rounded-xl border border-line object-contain" />}
      {error && <ErrorBox error={error} />}
      <Button size="sm" onClick={() => void downloadFile(path, name)}>
        <Download className="h-4 w-4" /> Скачать
      </Button>
      <p className="text-xs text-muted">Каждый просмотр вложения записывается в журнал.</p>
    </div>
  );
}

function eventText(e: IdeaEvent): string {
  const kind = e.kind;
  switch (kind) {
    case "create":
    case "created":
      return "Идея отправлена";
    case "status":
      return `Статус: ${e.from_status ? `${IDEA_STATUS[e.from_status]?.[0] ?? e.from_status} → ` : ""}${e.to_status ? (IDEA_STATUS[e.to_status]?.[0] ?? e.to_status) : ""}`;
    case "merge":
    case "merged": {
      const n = e.details?.into_number ?? e.details?.merged_into_number;
      return n ? `Объединена с №${String(n)}` : "Объединена с другой идеей";
    }
    case "merged_in": {
      const n = e.details?.number ?? e.details?.from_number;
      return n ? `Присоединена идея №${String(n)}` : "Присоединён дубль";
    }
    case "reply":
      return "Ответ автору";
    case "note":
      return "Заметка";
    case "claim":
      return "Взята в работу";
    case "release":
      return "Снята с исполнителя";
    case "classify":
      return "Изменены раздел и тип";
    case "triage":
      return "Разбор агентом";
    default:
      return kind || "Событие";
  }
}

function classifyText(details: Record<string, unknown>) {
  const before = details.before as { section?: string; type?: string } | undefined;
  const after = details.after as { section?: string; type?: string } | undefined;
  const sections = IDEA_SECTION as Record<string, string>, types = IDEA_TYPE as Record<string, string>;
  return [before?.section && after?.section && before.section !== after.section ? `${sections[before.section] ?? before.section} → ${sections[after.section] ?? after.section}` : "", before?.type && after?.type && before.type !== after.type ? `${types[before.type] ?? before.type} → ${types[after.type] ?? after.type}` : ""].filter(Boolean).join(" · ");
}

function History({ events }: { events: IdeaEvent[] }) {
  const list = [...events].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!list.length) return <p className="text-sm text-muted">Событий нет</p>;
  return (
    <ol className="space-y-3">
      {list.map((e) => (
        <li key={e.id} className="border-l-2 border-line pl-3">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-medium text-ink">{eventText(e)}</span>
            <span className="tabular text-xs text-muted">{fmtDateTime(e.created_at)}</span>
            <span className="text-xs text-muted">{actorName(e.actor)}{viaAgent(e)}</span>
            {e.kind === "status" && e.notified === false && <Badge tone="warning">без уведомления</Badge>}
          </div>
          {e.kind === "classify" && e.details && <p className="mt-1 text-xs text-muted">{classifyText(e.details)}</p>}
          {e.kind === "triage" && <p className="mt-1 text-xs text-muted">{e.details?.status === "ok" ? "Разбор готов" : e.details?.status === "failed" ? "Разбор завершился ошибкой" : "Разбор запущен"}{e.details?.manual ? " · вручную" : " · автоматически"}</p>}
          {e.reply && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">Ответ: {e.reply}</p>}
          {e.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{e.note}</p>}
          {e.reason && <p className="mt-1 break-words text-xs text-muted">Основание: {e.reason}</p>}
        </li>
      ))}
    </ol>
  );
}

function Notes({ idea, onDone }: { idea: IdeaDetail; onDone: (msg: string) => void }) {
  const notes = [...idea.notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/ideas/${encodeURIComponent(idea.id)}/note`, { method: "POST", body: { text: text.trim() } });
      setText("");
      onDone("Заметка добавлена");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      {notes.length === 0 && <p className="text-sm text-muted">Заметок пока нет. Автор их не видит.</p>}
      {notes.map((n) => (
        <div key={n.id} className="rounded-xl bg-panel px-3 py-2">
          <div className="text-xs text-muted">
            {actorName(n.actor)}{viaAgent(n)} · <span className="tabular">{fmtDateTime(n.created_at)}</span>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{n.note}</p>
        </div>
      ))}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="Новая заметка"
        placeholder="Внутренняя заметка — видят только администраторы"
        className="w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
      {error && <ErrorBox error={error} />}
      <div className="flex justify-end">
        <Button size="sm" disabled={busy || !text.trim()} onClick={add}>Добавить заметку</Button>
      </div>
    </div>
  );
}

function IdeaLink({ r }: { r: IdeaRef }) {
  return (
    <Link to={`/ideas/${r.id}`} className="min-w-0 text-sm text-ink hover:text-accent-text">
      <span className="tabular mr-1 text-ink-2">№{r.number}</span>
      <span className="break-words">{r.title}</span>
    </Link>
  );
}

/** Объединение по номеру — для дублей, которые поиск похожих не нашёл (например, на другом языке) */
function MergeByNumber({ idea, onMerge }: { idea: IdeaDetail; onMerge: (r: IdeaRef) => void }) {
  const [num, setNum] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const find = async () => {
    const n = Number(num.replace(/[^\d]/g, ""));
    if (!n) return setErr("Введите номер идеи");
    if (n === idea.number) return setErr("Нельзя объединить идею саму с собой");
    setBusy(true);
    setErr(null);
    try {
      const res = await api<IdeaList>(`/admin/ideas?q=${encodeURIComponent(`№${n}`)}&limit=20`);
      const r = res.items.find((i) => i.number === n);
      if (!r) setErr(`Идея №${n} не найдена`);
      else if (!canBeMergeTarget(r.status)) setErr(`№${n} — ${IDEA_STATUS[r.status][0].toLowerCase()}, в неё объединять нельзя`);
      else onMerge({ id: r.id, number: r.number, title: r.title, status: r.status });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Не удалось найти идею");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="mt-3 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void find();
      }}
    >
      <label htmlFor="merge-number" className="mb-1 block text-xs font-medium text-ink-2">Объединить с идеей по номеру</label>
      <div className="flex flex-wrap gap-2">
        <input id="merge-number" value={num} onChange={(e) => setNum(e.target.value)} inputMode="numeric" placeholder="№" className={`${inputCls} w-28`} />
        <Button size="sm" type="submit" disabled={busy || !num.trim()}>
          <Layers className="h-4 w-4" /> Найти и объединить
        </Button>
      </div>
      {err && <p role="alert" className="mt-1 text-xs text-danger">{err}</p>}
    </form>
  );
}

function Similar({ idea, mayMerge, onMerge }: { idea: IdeaDetail; mayMerge: boolean; onMerge: (r: IdeaRef) => void }) {
  if (!idea.similar.length)
    return (
      <>
        <p className="text-sm text-muted">Похожих идей не найдено</p>
        {mayMerge && <MergeByNumber idea={idea} onMerge={onMerge} />}
      </>
    );
  return (
    <>
    <ul className="divide-y divide-line">
      {idea.similar.map((r) => {
        const target = canBeMergeTarget(r.status);
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 basis-56">
              <IdeaLink r={r} />
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <IdeaStatusBadge status={r.status} />
                {r.score != null && <span className="tabular text-xs text-muted">сходство {Math.round(r.score * 100)}%</span>}
              </div>
            </div>
            {mayMerge && (
              <Button size="sm" disabled={!target} title={target ? `Объединить №${idea.number} с №${r.number}` : "В отклонённую или объединённую идею объединять нельзя"} onClick={() => onMerge(r)}>
                <Layers className="h-4 w-4" /> Объединить
              </Button>
            )}
          </li>
        );
      })}
    </ul>
    {mayMerge && <MergeByNumber idea={idea} onMerge={onMerge} />}
    </>
  );
}

export default function IdeaCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const roles = me?.roles ?? [];
  const { data: idea, error, loading, reload } = useApi<IdeaDetail>(`/admin/ideas/${encodeURIComponent(id)}`);
  const { data: tplData } = useApi<IdeaTemplate[] | { items: IdeaTemplate[] }>("/admin/ideas/templates");
  const templates: IdeaTemplate[] = Array.isArray(tplData) ? tplData : (tplData?.items ?? []);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeWarning, setNoticeWarning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mergeInto, setMergeInto] = useState<IdeaRef | null>(null);
  const [draft, setDraft] = useState<(ReplyDraft & { ideaId: string }) | null>(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const waiting = !idea?.triage || idea.triage.status === "pending";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") reload(); }, 5000);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  if (error && !idea) return (<><BackLink to="/ideas" label="Идеи" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!idea) return loading ? <Spinner /> : null;

  const handle = canHandleIdeas(roles);
  const mine = !!idea.assignee && personId(idea.assignee) === me?.user_id;
  const open = idea.status === "submitted" || idea.status === "in_review" || idea.status === "planned";
  const mayDelete = idea.can_delete ?? handle;
  const done = (msg: string, warning = false) => {
    setNotice(msg);
    setNoticeWarning(warning);
    setActionError(null);
    reload();
  };

  const act = async (path: "claim" | "release") => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await api(`/admin/ideas/${encodeURIComponent(idea.id)}/${path}`, { method: "POST" });
      done(path === "claim" ? "Идея закреплена за вами" : "Закрепление снято");
      void refreshIdeaCounts();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const merge = async (reason: string) => {
    if (!mergeInto) return;
    try {
      await api(`/admin/ideas/${encodeURIComponent(idea.id)}/merge`, { method: "POST", body: { into_id: mergeInto.id, reason } });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw new Error("Объединить нельзя: основная идея отклонена или уже объединена", { cause: e });
      throw e;
    }
    done(`Идея объединена с №${mergeInto.number}, автор получит уведомление`);
    void refreshIdeaCounts();
  };

  const mergedInto = idea.merged_into ?? null;
  const authorId = personId(idea.author);
  const authorLang = idea.lang;
  const activeDraft = draft?.ideaId === idea.id ? draft : null;

  return (
    <>
      <PageHeader
        back={<BackLink to="/ideas" label="Идеи" />}
        title={
          <span>
            {/* Заголовок, совпадающий с началом описания, не дублируем: описание — ниже целиком */}
            {titleRepeatsDescription(idea.title, idea.description)
              ? <>Идея <span className="tabular text-ink-2">№{idea.number}</span></>
              : <><span className="tabular text-ink-2">№{idea.number}</span> {idea.title}</>}
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <IdeaStatusBadge status={idea.status} />
            {idea.submitted_by_agent && <AgentLabel name={idea.agent_name} />}
            <ReplyTimer due={idea.first_reply_due} repliedAt={idea.first_reply_at} status={idea.status} daysLeft={idea.days_left} />
            <span>Подана {fmtDateTime(idea.created_at)}</span>
          </span>
        }
        actions={
          (handle && open) || mayDelete ? (
            <>
              {handle && open && idea.assignee && (
                <span className="text-sm text-ink-2">
                  <Lock className="mr-1 inline h-3.5 w-3.5" />
                  {mine ? "В работе у вас" : `В работе у ${personName(idea.assignee)}`}
                </span>
              )}
              {handle && open && !idea.assignee && (
                <Button variant="primary" disabled={busy} onClick={() => act("claim")}>
                  <Hand className="h-4 w-4" /> Взять в работу
                </Button>
              )}
              {handle && open && mine && (
                <Button disabled={busy} onClick={() => act("release")}>
                  <Undo2 className="h-4 w-4" /> Снять с себя
                </Button>
              )}
              {mayDelete && (
                <Button variant="danger" disabled={busy} onClick={() => setDeleting(true)} data-testid="idea-delete">
                  <Trash2 className="h-4 w-4" /> {t("idel.button")}
                </Button>
              )}
            </>
          ) : null
        }
      />

      {notice && <div role="status" className={`mb-4 rounded-xl border px-4 py-3 text-sm ${noticeWarning ? "border-warning/30 bg-warning-soft text-ink-2" : "border-success/30 bg-success-soft text-success"}`}>{notice}</div>}
      {actionError && <div className="mb-4"><ErrorBox error={actionError} /></div>}
      {mergedInto && (
        <div className="mb-4 rounded-xl border border-line bg-panel px-4 py-3 text-sm text-ink">
          Объединена с{" "}
          <Link to={`/ideas/${mergedInto.id}`} className="font-medium text-accent-text hover:underline">№{mergedInto.number} «{mergedInto.title}»</Link>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <Card title="Идея">
            <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-xs text-muted">Раздел</dt>
                <dd className="mt-0.5 text-ink">{IDEA_SECTION[idea.section] ?? idea.section}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">Тип</dt>
                <dd className="mt-0.5 text-ink">{IDEA_TYPE[idea.type] ?? idea.type}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">Исполнитель</dt>
                <dd className="mt-0.5 break-words text-ink">{idea.assignee ? personName(idea.assignee) : <span className="text-subtle">не назначен</span>}</dd>
              </div>
            </dl>
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink">{idea.description}</p>
            {(idea.planned_stage || idea.done_link) && (
              <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
                {idea.planned_stage && (
                  <div>
                    <dt className="text-xs text-muted">Ориентировочный этап</dt>
                    <dd className="mt-0.5 text-ink">{idea.planned_stage}</dd>
                  </div>
                )}
                {idea.done_link && (
                  <div>
                    <dt className="text-xs text-muted">Где посмотреть</dt>
                    <dd className="mt-0.5 break-all">
                      <a href={idea.done_link} target="_blank" rel="noreferrer" className="text-accent-text hover:underline">{idea.done_link}</a>
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </Card>

          <TriagePanel idea={idea} editable={handle && idea.can_act !== false} mayMerge={handle && canMerge(idea.status)} mayReply={handle && idea.can_act !== false && idea.status !== "merged"} onDone={done} onMerge={setMergeInto} onDraft={(text, lang) => {
            setDraft({ text, lang, nonce: Date.now(), ideaId: idea.id });
            setNoticeWarning(false);
            setNotice("Черновик подставлен в решение. Проверьте текст — ответ ещё не отправлен.");
            requestAnimationFrame(() => document.getElementById("idea-decision")?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }} />

          <div className="grid gap-5 2xl:grid-cols-2">
            <Card title="Вложение">
              <Attachment idea={idea} />
            </Card>
            <Card title="Контекст страницы">
              <ContextList ctx={idea.page_context} />
            </Card>
          </div>

          <Card title={`Похожие идеи${idea.similar.length ? ` · ${idea.similar.length}` : ""}`}>
            <Similar idea={idea} mayMerge={handle && canMerge(idea.status)} onMerge={setMergeInto} />
            {idea.merged.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <div className="mb-2 text-xs font-medium text-muted">Объединены с этой идеей · {idea.merged.length}</div>
                <ul className="space-y-1.5">
                  {idea.merged.map((r) => (
                    <li key={r.id}><IdeaLink r={r} /></li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card title="История">
            <History events={idea.history} />
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card title="Автор">
            <dl className="space-y-2.5 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted">Пользователь</dt>
                <dd className="mt-0.5 break-words text-ink">
                  {idea.author?.name && <div>{idea.author.name}</div>}
                  {canAccess(roles, "users") && authorId ? (
                    <Link to={`/users/${authorId}`} className="break-all text-accent-text hover:underline">{idea.author?.email}</Link>
                  ) : (
                    <span className="break-all">{idea.author?.email ?? "—"}</span>
                  )}
                </dd>
              </div>
              {authorLang && (
                <div>
                  <dt className="text-xs text-muted">Язык</dt>
                  <dd className="mt-0.5 text-ink">{LANG_NAME[authorLang]}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted">Связь по почте</dt>
                <dd className={`mt-0.5 inline-flex items-center gap-1.5 ${idea.contact_allowed ? "text-success" : "text-ink-2"}`}>
                  {idea.contact_allowed ? <MailCheck className="h-4 w-4" /> : <MailX className="h-4 w-4" />}
                  {idea.contact_allowed ? "Можно написать автору" : "Автор не разрешил связь"}
                </dd>
              </div>
              {idea.author_other_ideas !== undefined && (
                <div>
                  <dt className="text-xs text-muted">Другие идеи автора</dt>
                  <dd className="mt-0.5 text-ink">
                    {idea.author_other_ideas > 0 && idea.author ? (
                      <Link to={`/ideas?q=${encodeURIComponent(idea.author.email)}`} className="text-accent-text hover:underline">{idea.author_other_ideas}</Link>
                    ) : (
                      "нет"
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </Card>

          {handle && idea.can_act !== false ? (
            <div id="idea-decision" className="scroll-mt-5">
              {/* История и заметки обновляются, не сбрасывая незавершённый ответ. */}
              <DecisionPanel key={`${idea.id}:${idea.status}:${activeDraft?.nonce ?? 0}`} idea={idea} roles={roles} templates={templates} draft={activeDraft} onDone={(msg) => { setDraft(null); done(msg); }} />
            </div>
          ) : (
            <Card title="Решение">
              <p className="text-sm text-muted">Только просмотр.</p>
            </Card>
          )}

          <Card title="Заметки">
            <Notes key={idea.notes.length} idea={idea} onDone={done} />
          </Card>
        </div>
      </div>

      {deleting && (
        <DeleteIdeaModal
          idea={idea}
          onClose={() => setDeleting(false)}
          onDeleted={(r) => {
            void refreshIdeaCounts();
            navigate("/ideas", { replace: true, state: { notice: tf("idel.done", { n: r.number }) } });
          }}
        />
      )}

      {mergeInto && (
        <ReasonModal
          title={`Объединить №${idea.number} с №${mergeInto.number}`}
          description={`Идея №${idea.number} получит статус «Объединена», автор увидит «Объединена с №${mergeInto.number}». Дальше работа идёт в карточке №${mergeInto.number}.`}
          confirmLabel="Объединить"
          onSubmit={merge}
          onClose={() => setMergeInto(null)}
        />
      )}
    </>
  );
}
