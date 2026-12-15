import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GitCompare } from "lucide-react";
import { fmtDateTime } from "../../../format";
import { Badge, Button, Empty, ErrorBox, Spinner } from "../../../components/ui";
import { CARD_SYNC, pointsText, versionLabel } from "../../../spec";
import { useRevisions } from "./useRevisions";
import { SpecShell } from "./Shell";

export default function SpecHistory() {
  const { items, loading, error, more, retry } = useRevisions();
  const navigate = useNavigate();
  const [fromPick, setFrom] = useState<string | null>(null);
  const [toPick, setTo] = useState<string | null>(null);
  // По умолчанию: «Было» — предыдущая ревизия, «Стало» — текущая
  const from = fromPick ?? items[1]?.short ?? null;
  const to = toPick ?? items[0]?.short ?? null;

  const compare = () => from && to && navigate(`/updates/spec/diff?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

  return (
    <SpecShell>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted">Отметьте «Было» и «Стало» и нажмите «Сравнить»: разница по разделам, добавленное зелёным, удалённое красным.</p>
        <Button variant="primary" onClick={compare} disabled={!from || !to || from === to} data-testid="spec-compare">
          <GitCompare className="h-4 w-4" /> Сравнить
        </Button>
      </div>
      {error && !items.length ? (
        <ErrorBox error={error} onRetry={retry} />
      ) : loading && !items.length ? (
        <Spinner />
      ) : !items.length ? (
        <div className="rounded-2xl border border-line bg-card"><Empty>Ревизий пока нет — ТЗ ещё не синхронизировано.</Empty></div>
      ) : (
        <>
          <ul data-testid="spec-revisions" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            <li className="hidden grid-cols-[3.5rem_3.5rem_minmax(0,1fr)_10rem_10rem_8rem] items-center gap-3 bg-panel-2 px-4 py-2 text-xs font-medium text-muted md:grid">
              <span>Было</span>
              <span>Стало</span>
              <span>Версия</span>
              <span>Правка в gist</span>
              <span>Синхронизировано</span>
              <span className="text-right">Разделов изменено</span>
            </li>
            {items.map((r) => (
              <li key={r.revision_id} data-testid="spec-revision" className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-4 py-3 text-sm md:grid-cols-[3.5rem_3.5rem_minmax(0,1fr)_10rem_10rem_8rem]">
                <label className="flex items-center gap-1.5 text-xs text-muted md:justify-start">
                  <input type="radio" name="from" checked={from === r.short} onChange={() => setFrom(r.short)} aria-label={`Было: ${versionLabel(r)}`} className="h-4 w-4 accent-[var(--color-danger)]" />
                  <span className="md:hidden">Было</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  <input type="radio" name="to" checked={to === r.short} onChange={() => setTo(r.short)} aria-label={`Стало: ${versionLabel(r)}`} className="h-4 w-4 accent-[var(--color-success)]" />
                  <span className="md:hidden">Стало</span>
                </label>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link to={r.is_current ? "/updates/spec" : `/updates/spec?rev=${encodeURIComponent(r.short)}`} className="font-semibold text-ink hover:underline">{versionLabel(r)}</Link>
                    <span className="font-mono text-xs text-muted">{r.short}</span>
                    {r.is_current && <Badge tone="success">Текущая</Badge>}
                    {r.update_id && <Link to={`/updates/${r.update_id}`} className="text-xs text-accent-text hover:underline">карточка</Link>}
                    {r.card_sync && CARD_SYNC[r.card_sync] && (
                      <span data-card-sync={r.card_sync} title={r.card_sync === "conflict" ? "Карточку правил человек: синхронизация её не перезаписала, а сохранила предложение в истории правок" : undefined}>
                        <Badge tone={CARD_SYNC[r.card_sync][1]}>{CARD_SYNC[r.card_sync][0]}</Badge>
                      </span>
                    )}
                  </div>
                  {r.changes_count ? <p className="text-xs text-muted">«Изменения в версии»: {pointsText(r.changes_count)}</p> : null}
                </div>
                <span className="tabular col-span-3 text-xs text-muted md:col-span-1 md:text-sm md:text-ink-2"><span className="md:hidden">Правка в gist: </span>{fmtDateTime(r.gist_updated_at)}</span>
                <span className="tabular col-span-3 text-xs text-muted md:col-span-1 md:text-sm md:text-ink-2"><span className="md:hidden">Синхронизировано: </span>{fmtDateTime(r.synced_at)}</span>
                <span className="tabular col-span-3 text-xs text-muted md:col-span-1 md:text-right md:text-sm md:text-ink-2"><span className="md:hidden">Разделов изменено: </span>{r.sections_changed ?? "—"}</span>
              </li>
            ))}
          </ul>
          {error && <div className="mt-3"><ErrorBox error={error} onRetry={more ?? retry} /></div>}
          {more && (
            <div className="mt-3 flex justify-center">
              <Button onClick={more} disabled={loading}>{loading ? "Загрузка…" : "Показать ещё"}</Button>
            </div>
          )}
        </>
      )}
    </SpecShell>
  );
}
