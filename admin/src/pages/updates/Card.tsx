import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Archive, ExternalLink, GitCommitHorizontal, GitPullRequest, Pencil, Rocket, Send, Trash2 } from "lucide-react";
import { ApiError, api } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { fmtDateTime } from "../../format";
import { ACTION, AUDIENCE, ENV, FIELD, KIND, MEDIA_ROLE, STATUS, canPublish, holdLabel, holdReasons, lastHold, personLabel, rights, type UpdateDetail, type UpdateRevision } from "../../updates";
import Crumbs from "../../components/Crumbs";
import { Button, Card, ConfirmModal, ErrorBox, Spinner } from "../../components/ui";
import Markdown from "./Markdown";
import NotifyUsers from "./NotifyUsers";
import { inlineMediaIds } from "./blocks";
import { AgentMark, Gallery, InlineMedia, KindBadge, UpdateStatusBadge } from "./common";

/** Значение поля в истории правок — словами, как в интерфейсе */
const LABELS: Record<string, Record<string, string>> = {
  status: Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v[0]])),
  kind: Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, v[0]])),
  audience: AUDIENCE, environment: ENV, role: MEDIA_ROLE,
};
const one = (field: string, v: unknown): string => {
  if (v && typeof v === "object") return "ref" in v ? String((v as { ref: unknown }).ref) : "…";
  return LABELS[field]?.[String(v)] ?? String(v);
};
const show = (field: string, v: unknown) => {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "—";
  const text = Array.isArray(v) ? v.map((x) => one(field, x)).join(", ") : field === "released_at" ? fmtDateTime(String(v)) : one(field, v);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

/** Полное значение предложения синка — текстом, для переноса вручную */
const full = (field: string, v: unknown): string => {
  if (v === null || v === undefined || v === "") return "";
  if (Array.isArray(v)) return v.map((x) => one(field, x)).join(", ");
  return field === "released_at" ? fmtDateTime(String(v)) : one(field, v);
};

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="text-xs font-medium text-accent-text hover:underline" onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      {done ? "Скопировано" : "Скопировать"}
    </button>
  );
}

/** spec_sync_conflict (контракт admin_spec §6): карточку правил человек — синк её не тронул, а сохранил предложение.
 *  diff: {поле: [значение в карточке, предложение синка], spec_revision: [прошлая, новая]} */
function SyncProposal({ r }: { r: UpdateRevision }) {
  const entries = Object.entries(r.diff ?? {});
  const rev = entries.find(([k]) => k === "spec_revision")?.[1];
  const fields = entries.filter(([k]) => k !== "spec_revision");
  const short = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 7) : "—");
  return (
    <li data-revision="spec_sync_conflict" className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="font-medium text-warning">{ACTION.spec_sync_conflict}</span>
        <span className="text-muted">{r.actor_agent ? `агент ${r.actor_agent}` : personLabel(r.actor)}</span>
        <span className="tabular text-xs text-muted">{fmtDateTime(r.at)}</span>
      </div>
      <p className="mt-1 text-xs text-ink-2">
        Карточку правил человек, поэтому синхронизация её не перезаписала. Ниже — что предлагает новая ревизия ТЗ{rev ? <> (<span className="font-mono">{short(rev[0])}</span> → <span className="font-mono">{short(rev[1])}</span>)</> : null}; нужное перенесите вручную через «Редактировать».
      </p>
      {fields.length > 0 && (
        <ul className="mt-1.5 space-y-1.5 text-xs">
          {fields.map(([k, [card, proposal]]) => (
            <li key={k} data-proposal-field={k} className="rounded-xl bg-panel-2 p-2.5 [overflow-wrap:anywhere]">
              <div className="font-medium text-ink">{FIELD[k] ?? k}</div>
              <div className="mt-0.5 text-muted">в карточке: <span className="text-ink-2">{show(k, card)}</span></div>
              <div className="mt-0.5 text-muted">предложение: <span className="text-ink">{show(k, proposal)}</span></div>
              {full(k, proposal).length > 80 || (k === "body" && full(k, proposal)) ? (
                <details className="mt-1">
                  <summary className="cursor-pointer select-none text-accent-text">Предложение целиком</summary>
                  <pre className="thin-scroll mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-card p-2 font-sans text-ink-2">{full(k, proposal)}</pre>
                  <div className="mt-1"><CopyButton text={full(k, proposal)} /></div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Причины задержки: подпись и код (код — для поиска в контракте ленты) */
function Reasons({ codes }: { codes: string[] }) {
  return (
    <ul className="mt-1 flex flex-wrap gap-1.5 text-xs">
      {codes.map((c) => (
        <li key={c} data-hold-reason={c} className="rounded-lg bg-panel-2 px-2 py-0.5 text-ink-2">
          {holdLabel(c)}{holdLabel(c) !== c && <span className="ml-1 font-mono text-muted">{c}</span>}
        </li>
      ))}
    </ul>
  );
}

/** autopublish_hold: автопубликация оставила запись черновиком; diff {problems: [null, коды]} */
function HoldRevision({ r }: { r: UpdateRevision }) {
  const codes = holdReasons(r.diff);
  return (
    <li data-revision="autopublish_hold" className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="font-medium text-warning">{ACTION.autopublish_hold}</span>
        <span className="text-muted">{r.actor_agent ? `агент ${r.actor_agent}` : personLabel(r.actor)}</span>
        <span className="tabular text-xs text-muted">{fmtDateTime(r.at)}</span>
      </div>
      {codes.length > 0 ? <Reasons codes={codes} /> : <p className="mt-1 text-xs text-muted">Причина не указана</p>}
    </li>
  );
}

function Revision({ r }: { r: UpdateRevision }) {
  if (r.action === "spec_sync_conflict") return <SyncProposal r={r} />;
  if (r.action === "autopublish_hold") return <HoldRevision r={r} />;
  const diff = r.diff ? Object.entries(r.diff) : [];
  return (
    <li className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="font-medium text-ink">{ACTION[r.action] ?? r.action}</span>
        <span className="text-muted">{r.actor_agent ? `агент ${r.actor_agent}` : personLabel(r.actor)}</span>
        <span className="tabular text-xs text-muted">{fmtDateTime(r.at)}</span>
      </div>
      {diff.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-muted">
          {diff.map(([k, [was, now]]) => (
            <li key={k} className="[overflow-wrap:anywhere]">
              {FIELD[k] ?? k}: <span className="line-through">{show(k, was)}</span> → <span className="text-ink-2">{show(k, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function UpdateCard() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { me } = useSession();
  const { data: u, error, loading, reload } = useApi<UpdateDetail>(`/admin/updates/${encodeURIComponent(id)}`);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const { hash } = useLocation();
  // ссылка «истории правок» из синхронизации ТЗ (…#history): прокрутить к истории, когда карточка загрузилась
  const loaded = Boolean(u);
  useEffect(() => {
    if (loaded && hash === "#history") document.getElementById("history")?.scrollIntoView({ block: "start" });
  }, [loaded, hash]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!u) return loading ? <Spinner /> : null;

  const can = rights(u, me);
  const inline = inlineMediaIds(u.body ?? "");
  const gallery = u.media.filter((m) => !inline.has(m.id));
  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/admin/updates/${encodeURIComponent(u.id)}/${path}`, { method: "POST", body });
      reload();
    } catch (e) {
      const err = e as ApiError;
      setActionError(err.code === "update_incomplete" ? "Чтобы отправить на проверку, заполните заголовок, краткое описание и хотя бы один раздел." : err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/admin/updates/${encodeURIComponent(u.id)}`, { method: "DELETE" });
      navigate("/updates");
    } catch (e) {
      setActionError((e as ApiError).message);
      setBusy(false);
    }
  };
  const prs = u.links.filter((l) => l.kind === "pr");
  const commits = u.links.filter((l) => l.kind === "commit");
  const deploys = u.links.filter((l) => l.kind === "deploy");
  const hasRefs = u.tz_refs.length + u.tasks.length + u.links.length > 0;
  const hold = lastHold(u);

  return (
    <>
      <Crumbs items={[{ label: "Обновления платформы", to: "/updates" }, { label: u.title }]} />
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-ink">{u.title}</h1>
          <div data-testid="update-meta" className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted">
            <KindBadge kind={u.kind} />
            <UpdateStatusBadge status={u.status} />
            <span className="tabular">{u.released_at ? `выпущено ${fmtDateTime(u.released_at)}` : `создано ${fmtDateTime(u.created_at)}`}</span>
            <span>· {ENV[u.environment] ?? u.environment}</span>
            {u.version && <span className="tabular">· версия {u.version}</span>}
            <span>· {AUDIENCE[u.audience] ?? u.audience}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {u.areas.map((a) => <span key={a} className="rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink-2">{a}</span>)}
            {u.author_agent ? <AgentMark name={u.author_agent} /> : u.author && <span className="text-xs text-muted">Автор: {personLabel(u.author)}</span>}
            {u.published_by && <span className="text-xs text-muted">· опубликовал {personLabel(u.published_by)}</span>}
          </div>
        </div>
        {(can.edit || can.submit || can.publish || can.archive || can.delete) && (
          <div className="flex flex-wrap items-center gap-2" data-testid="update-actions">
            {can.edit && (
              <Link to={`/updates/${u.id}/edit`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
                <Pencil className="h-4 w-4" /> Править
              </Link>
            )}
            {can.submit && u.status === "draft" && <Button disabled={busy} onClick={() => void act("submit")}><Send className="h-4 w-4" /> На проверку</Button>}
            {can.publish && u.status !== "published" && u.status !== "archived" && <Button variant="primary" disabled={busy} onClick={() => void act("publish", u.notify_users ? { notify_users: true } : {})}><Rocket className="h-4 w-4" /> Опубликовать</Button>}
            {can.archive && u.status !== "archived" && <Button variant="ghost" disabled={busy} onClick={() => setConfirm("archive")}><Archive className="h-4 w-4" /> В архив</Button>}
            {can.delete && <Button variant="ghost" disabled={busy} aria-label="Удалить" onClick={() => setConfirm("delete")}><Trash2 className="h-4 w-4" /></Button>}
          </div>
        )}
      </div>
      {actionError && <div className="mb-4"><ErrorBox error={actionError} /></div>}
      {hold && (
        <section role="note" data-testid="update-hold" data-edited={hold.edited || undefined} className="mb-4 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-ink">
          <div className="font-medium">{hold.edited ? "После задержки автопубликацией запись правили" : "Автопубликация оставила запись черновиком"}</div>
          <p className="mt-0.5 text-xs text-ink-2">
            Задержано <span className="tabular">{fmtDateTime(hold.at)}</span>.{" "}
            {hold.edited
              ? "Причины ниже — на момент задержки, после правки они могли уйти. Автопубликация запись больше не проверяет: проверьте и опубликуйте вручную."
              : "Текст не менялся. Если запись поправит человек, автопубликация её больше не тронет — опубликуйте вручную."}
          </p>
          <Reasons codes={hold.reasons} />
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Card>
            {u.summary && <p className="mb-4 break-words text-[15px] font-medium text-ink">{u.summary}</p>}
            <Markdown text={u.body ?? ""} media={(mid, caption) => <InlineMedia updateId={u.id} all={u.media} id={mid} caption={caption} />} />
          </Card>
          {gallery.length > 0 && (
            <Card title={`Картинки (${gallery.length})`}>
              <Gallery updateId={u.id} items={gallery} all={u.media} />
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {u.notify_users !== undefined && u.audience === "users" && <NotifyUsers u={u} canManage={canPublish(me)} onChange={reload} />}
          <Card title="Связи">
            {!hasRefs ? (
              <p className="text-sm text-muted">Связей нет</p>
            ) : (
              <dl className="space-y-3 text-sm">
                {u.tz_refs.length > 0 && (
                  <div><dt className="text-xs text-muted">Пункты ТЗ</dt><dd className="mt-0.5 break-words text-ink">{u.tz_refs.join(", ")}</dd></div>
                )}
                {u.tasks.length > 0 && (
                  <div>
                    <dt className="text-xs text-muted">Задачи</dt>
                    <dd className="mt-1 flex flex-wrap gap-1">
                      {u.tasks.map((t) => <Link key={t} to={`/updates?q=${t}`} className="rounded-full px-1.5 py-0.5 font-mono text-xs text-accent-text ring-1 ring-accent/30 hover:bg-accent-soft">{t}</Link>)}
                    </dd>
                  </div>
                )}
                {([["PR", prs, GitPullRequest], ["Коммиты", commits, GitCommitHorizontal], ["Выкатки", deploys, ExternalLink]] as const).map(([label, list, Icon]) =>
                  list.length ? (
                    <div key={label}>
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="mt-0.5 space-y-1">
                        {list.map((l) => (
                          <a key={`${l.repo}#${l.ref}`} href={l.url} target="_blank" rel="noreferrer noopener" className="flex min-w-0 items-start gap-1.5 text-accent-text hover:underline">
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{l.repo ? `${l.repo.split("/").pop()} ${l.kind === "pr" ? `#${l.ref}` : l.ref.slice(0, 7)}` : l.ref}</span>
                          </a>
                        ))}
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
            )}
          </Card>
          <div id="history" className="scroll-mt-4">
            <Card title="История правок">
              {u.revisions?.length ? <ul className="divide-y divide-line">{u.revisions.map((r) => <Revision key={r.id} r={r} />)}</ul> : <p className="text-sm text-muted">Правок пока нет</p>}
            </Card>
          </div>
        </div>
      </div>

      {confirm === "archive" && (
        <ConfirmModal title="Перенести в архив?" confirmLabel="В архив" onClose={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void act("archive"); }}>
          Запись пропадёт из ленты опубликованных, но останется доступна по фильтру «В архиве».
        </ConfirmModal>
      )}
      {confirm === "delete" && (
        <ConfirmModal title="Удалить запись?" confirmLabel="Удалить" onClose={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void remove(); }}>
          Запись и её картинки будут удалены без возможности восстановления.
        </ConfirmModal>
      )}
    </>
  );
}
