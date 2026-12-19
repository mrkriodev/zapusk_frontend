import { Fragment, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AlertTriangle, ExternalLink, FileText, RefreshCw } from "lucide-react";
import { ApiError, api } from "../../../api";
import { useSession } from "../../../session";
import { fmtDateTime } from "../../../format";
import { Badge, Button, PageHeader } from "../../../components/ui";
import { SPEC_SYNC_PATH, SYNC_ERROR, SYNC_STATUS_TEXT, canSyncSpec, syncErrorText, versionLabel, type SpecRevision, type SpecSyncState, type SyncResult } from "../../../spec";
import { UpdatesTabs } from "../common";

/** Шапка раздела и вкладок; под ней — переключатель «Текст / История ревизий / Сравнение» */
export function SpecShell({ children }: { children: ReactNode }) {
  const { search } = useLocation();
  const rev = new URLSearchParams(search).get("rev");
  const sub: [string, string, boolean][] = [
    ["/updates/spec", "Текст", true],
    ["/updates/spec/history", "История ревизий", false],
    ["/updates/spec/diff", "Сравнение версий", false],
  ];
  return (
    <>
      <PageHeader title="Обновления платформы" subtitle="Актуальное ТЗ из gist: сервер сверяет его раз в час и хранит ревизии. Без пересказа и внешнего ИИ — исходный текст как есть." />
      <UpdatesTabs />
      <nav aria-label="ТЗ" className="thin-scroll -mx-1 mb-4 flex gap-4 overflow-x-auto border-b border-line px-1 text-sm">
        {sub.map(([to, label, end]) => (
          <NavLink
            key={to}
            to={to + (rev && to === "/updates/spec" ? `?rev=${encodeURIComponent(rev)}` : "")}
            end={end}
            className={({ isActive }) => `-mb-px shrink-0 whitespace-nowrap border-b-2 py-2 font-medium transition-colors ${isActive ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {children}
    </>
  );
}

type Notice = { tone: "ok" | "info" | "error"; text: ReactNode };

/** «Синхронизировать сейчас» — только superadmin; остальным кнопки нет (сервер всё равно ответит 403) */
export function SyncButton({ onDone }: { onDone: () => void }) {
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  if (!canSyncSpec(me)) return null;
  const run = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<SyncResult>(SPEC_SYNC_PATH, { method: "POST", body: {} });
      const stored = r.status === "stored";
      setNotice({
        tone: stored && r.revision?.card_sync !== "conflict" ? "ok" : "info",
        text: (
          <>
            {SYNC_STATUS_TEXT[r.status] ?? r.status}
            {stored && r.version && ` Версия ${r.version}.`}
            {r.revision?.card_sync === "conflict" && r.revision.update_id && (
              <>
                {" "}Карточку правил человек — она не перезаписана, предложение синхронизации сохранено в её{" "}
                <Link to={`/updates/${r.revision.update_id}#history`} data-testid="spec-sync-conflict" className="font-medium underline underline-offset-2">истории правок</Link>.
              </>
            )}
            {r.revision?.card_sync === "updated" && r.revision.update_id && !r.created_update_id && (
              <>
                {" "}
                <Link to={`/updates/${r.revision.update_id}`} className="font-medium underline underline-offset-2">Черновик карточки обновлён</Link>.
              </>
            )}
            {r.created_update_id && (
              <>
                {" "}
                <Link to={`/updates/${r.created_update_id}`} className="font-medium underline underline-offset-2">Черновик карточки «ТЗ обновлено»</Link>
              </>
            )}
          </>
        ),
      });
      onDone();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "unknown", String(e));
      setNotice({ tone: "error", text: syncErrorText(err.code, err.status, err.message) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="primary" onClick={() => void run()} disabled={busy} data-testid="spec-sync">
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> {busy ? "Синхронизация…" : "Синхронизировать сейчас"}
      </Button>
      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          data-testid="spec-sync-notice"
          className={`basis-full rounded-xl border px-4 py-3 text-sm ${notice.tone === "error" ? "border-danger/30 bg-danger-soft text-danger" : notice.tone === "ok" ? "border-success/30 bg-success-soft text-success" : "border-line bg-panel text-ink-2"}`}
        >
          {notice.text}
        </div>
      )}
    </>
  );
}

// Десятичные мегабайты — как размер файла в gist (1 383 053 байт → «1,38 МБ»)
const sizeText = (n: number | null | undefined) => (n ? `${(n / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} МБ` : null);

/** Имя файла с переносом только после «_» и «-», а не посреди слова: «v7.48.md» (версия с расширением) не рвётся.
 *  Слишком длинный кусок без разделителей переносится как крайняя мера (break-words). */
function FileName({ name }: { name: string }) {
  const parts = name.split(/(?<=[_-])/).filter(Boolean);
  return (
    <span data-testid="spec-file-name" title={name} className="break-words">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {p}
        </Fragment>
      ))}
    </span>
  );
}

/** Версия, время правки gist и синхронизации, ссылка на gist, состояние автосинхронизации */
export function SpecMeta({ revision, sync, onSynced, viewingOld }: { revision: SpecRevision | null; sync: SpecSyncState; onSynced: () => void; viewingOld?: boolean }) {
  return (
    <section data-testid="spec-meta" className="mb-4 rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
            <h2 className="text-lg font-semibold text-ink" data-testid="spec-version">{revision ? `ТЗ ${versionLabel(revision)}` : "ТЗ ещё не загружено"}</h2>
            {revision && (revision.is_current ? <Badge tone="success">Текущая ревизия</Badge> : <Badge tone="warning">Старая ревизия</Badge>)}
            {revision && <span className="font-mono text-xs text-muted" title={revision.revision_id}>{revision.short}</span>}
          </div>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm sm:gap-x-6">
            {revision && (
              <>
                <dt className="text-muted">Правка в gist</dt>
                <dd className="tabular text-ink-2">{fmtDateTime(revision.gist_updated_at)}</dd>
                <dt className="text-muted">Синхронизировано</dt>
                <dd className="tabular text-ink-2" data-testid="spec-synced-at">{fmtDateTime(revision.synced_at)}</dd>
              </>
            )}
            <dt className="text-muted">Последняя проверка</dt>
            <dd className="tabular text-ink-2">
              {fmtDateTime(sync.checked_at)}
              {sync.enabled ? ` · автоматически раз в ${Math.round(sync.interval_s / 60)} мин` : " · автосинхронизация выключена"}
            </dd>
            {revision && (
              <>
                <dt className="text-muted">Файл</dt>
                <dd className="break-words text-ink-2">
                  <FileName name={revision.file_name} />
                  {sizeText(revision.size) && <span className="whitespace-nowrap text-muted"> · {sizeText(revision.size)}</span>}
                  {revision.sections_changed !== null && <span className="text-muted"> · <span className="whitespace-nowrap">разделов изменено: {revision.sections_changed}</span></span>}
                </dd>
              </>
            )}
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {revision && (
            <a href={revision.gist_url} target="_blank" rel="noopener noreferrer" data-testid="spec-gist-link" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
              <ExternalLink className="h-4 w-4" /> Gist
            </a>
          )}
          {revision?.update_id && (
            <Link to={`/updates/${revision.update_id}`} className="inline-flex h-10 items-center rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
              Карточка в ленте
            </Link>
          )}
          {!viewingOld && <SyncButton onDone={onSynced} />}
        </div>
      </div>
      {sync.last_error && (
        <p role="status" data-testid="spec-sync-error" className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Последняя синхронизация не удалась{sync.last_error_at ? ` (${fmtDateTime(sync.last_error_at)})` : ""}: {SYNC_ERROR[sync.last_error] ?? sync.last_error}. Показана сохранённая ревизия
            {sync.retry_after ? `, следующая попытка не раньше ${fmtDateTime(sync.retry_after)}` : ""}.
          </span>
        </p>
      )}
    </section>
  );
}
