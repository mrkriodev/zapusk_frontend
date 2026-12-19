import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { buildPath } from "../../../api";
import { useApi } from "../../../useApi";
import { fmtDateTime } from "../../../format";
import { selectCls } from "../../../components/selectCls";
import { Badge, Empty, ErrorBox, Spinner } from "../../../components/ui";
import { SPEC_DIFF_PATH, versionLabel, type DiffSection, type SpecDiff, type SpecRevisionItem } from "../../../spec";
import { useRevisions } from "./useRevisions";
import { SpecShell } from "./Shell";

const STATUS: Record<DiffSection["status"], [string, "success" | "danger" | "warning"]> = {
  added: ["Новый раздел", "success"],
  removed: ["Раздел удалён", "danger"],
  changed: ["Изменён", "warning"],
};

type Filter = "" | DiffSection["status"];
const FILTERS: [Filter, string][] = [["", "Все"], ["changed", "Изменённые"], ["added", "Новые"], ["removed", "Удалённые"]];

/** Ссылка на раздел в ТЗ нужной ревизии */
const specLink = (rev: SpecRevisionItem | undefined, revShort: string, anchor: string) =>
  `/updates/spec?${new URLSearchParams({ ...(rev?.is_current ? {} : { rev: revShort }), s: anchor }).toString()}`;

function Lines({ s }: { s: DiffSection }) {
  return (
    <div className="thin-scroll overflow-x-auto font-mono text-[12.5px] leading-relaxed">
      {s.hunks.map((h, i) => {
        if (h.op === "skip") return <div key={i} className="select-none bg-panel px-3 py-1 text-center text-xs text-muted">··· {h.count.toLocaleString("ru-RU")} строк без изменений ···</div>;
        const cls =
          h.op === "add"
            ? "border-l-4 border-success bg-success-soft text-ink"
            : h.op === "del"
              ? "border-l-4 border-danger bg-danger-soft text-ink line-through decoration-danger/50"
              : "border-l-4 border-transparent text-muted";
        const sign = h.op === "add" ? "+" : h.op === "del" ? "−" : " ";
        return h.lines.map((l, j) => (
          <div key={`${i}-${j}`} data-op={h.op} className={`flex gap-2 px-2 py-px ${cls}`}>
            <span aria-hidden className={`w-3 shrink-0 select-none text-center ${h.op === "add" ? "text-success" : h.op === "del" ? "text-danger" : ""}`}>{sign}</span>
            <span className="sr-only">{h.op === "add" ? "добавлено: " : h.op === "del" ? "удалено: " : ""}</span>
            <span className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{l || " "}</span>
          </div>
        ));
      })}
    </div>
  );
}

export default function SpecDiffPage() {
  const [params, setParams] = useSearchParams();
  const { items, loading: revLoading, error: revError, retry } = useRevisions();
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  const filter = (params.get("status") || "") as Filter;
  const set = (patch: Record<string, string>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });

  // Без параметров: предыдущая → текущая
  useEffect(() => {
    if (!from && items.length >= 2) set({ from: items[1].short, to: to || items[0].short });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, from]);

  const { data, error, loading, reload } = useApi<SpecDiff>(from ? buildPath(SPEC_DIFF_PATH, { from, to }) : null);
  const byShort = useMemo(() => new Map(items.flatMap((r) => [[r.short, r], [r.revision_id, r]] as [string, SpecRevisionItem][])), [items]);
  const toRev = byShort.get(to) ?? items.find((r) => r.is_current);
  const fromRev = byShort.get(from);
  const sections = (data?.sections ?? []).filter((s) => !filter || s.status === filter);
  // Путь раздела без него самого и без общего для всех корня (заголовка # документа)
  const root = useMemo(() => {
    const firsts = new Set((data?.sections ?? []).map((s) => s.key.split(" / ")[0]));
    return firsts.size === 1 ? [...firsts][0] : null;
  }, [data]);
  const parentPath = (key: string) => {
    const parts = key.split(" / ").slice(0, -1);
    return (root && parts[0] === root ? parts.slice(1) : parts).join(" / ");
  };

  const option = (r: SpecRevisionItem) => (
    <option key={r.revision_id} value={r.short}>
      {versionLabel(r)} · {fmtDateTime(r.gist_updated_at)}{r.is_current ? " · текущая" : ""}
    </option>
  );

  return (
    <SpecShell>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 basis-56 gap-1 text-xs text-muted sm:flex-none">
          Было
          <select aria-label="Было" className={selectCls} value={from} onChange={(e) => set({ from: e.target.value })}>
            {!fromRev && from && <option value={from}>{from}</option>}
            {items.map(option)}
          </select>
        </label>
        <ArrowRight className="mb-2.5 hidden h-4 w-4 text-muted sm:block" aria-hidden />
        <label className="grid min-w-0 flex-1 basis-56 gap-1 text-xs text-muted sm:flex-none">
          Стало
          <select aria-label="Стало" className={selectCls} value={to || toRev?.short || ""} onChange={(e) => set({ to: e.target.value })}>
            {items.map(option)}
          </select>
        </label>
      </div>

      {revError && !items.length ? (
        <ErrorBox error={revError} onRetry={retry} />
      ) : !from ? (
        revLoading ? <Spinner /> : <div className="rounded-2xl border border-line bg-card"><Empty>Для сравнения нужны хотя бы две ревизии ТЗ.</Empty></div>
      ) : error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner label="Сравнение…" />
      ) : (
        <div className={loading ? "opacity-70" : ""}>
          <div data-testid="spec-diff-summary" className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-ink">{versionLabel({ ...data.from, short: fromRev?.short })} → {versionLabel({ ...data.to, short: toRev?.short })}</span>
            <Badge tone="warning">изменено разделов: {data.summary.changed}</Badge>
            <Badge tone="success">новых: {data.summary.added}</Badge>
            <Badge tone="danger">удалено: {data.summary.removed}</Badge>
            <span className="tabular text-muted">
              строк <span className="font-medium text-success">+{data.summary.lines_plus}</span> <span className="font-medium text-danger">−{data.summary.lines_minus}</span>
            </span>
          </div>
          <div className="thin-scroll -mx-1 mb-3 flex gap-1 overflow-x-auto px-1 py-1" role="group" aria-label="Какие разделы показать">
            {FILTERS.map(([v, l]) => (
              <button key={v} type="button" onClick={() => set({ status: v })} aria-pressed={filter === v} className={`inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-medium ${filter === v ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"}`}>
                {l}
              </button>
            ))}
          </div>
          {data.truncated && (
            <p role="status" className="mb-3 flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Разница большая — ответ обрезан по пределу строк. Полный текст — в ревизиях.
            </p>
          )}
          {!data.sections.length ? (
            <div className="rounded-2xl border border-line bg-card"><Empty>Тексты ревизий совпадают.</Empty></div>
          ) : !sections.length ? (
            <div className="rounded-2xl border border-line bg-card"><Empty>Таких разделов нет.</Empty></div>
          ) : (
            <div data-testid="spec-diff" className="space-y-3">
              {sections.map((s, i) => {
                const [label, tone] = STATUS[s.status];
                const anchor = s.anchor ?? s.anchor_from;
                const link = s.anchor ? specLink(toRev, to || toRev?.short || "", s.anchor) : s.anchor_from ? specLink(fromRev, from, s.anchor_from) : null;
                return (
                  <details key={s.key + i} open={i < 12} data-testid="spec-diff-section" data-status={s.status} className="group overflow-hidden rounded-2xl border border-line bg-card">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 hover:bg-panel">
                      <Badge tone={tone}>{label}</Badge>
                      <span className="min-w-0 flex-1 basis-48 break-words font-semibold text-ink">{s.title}</span>
                      <span className="tabular text-xs"><span className="text-success">+{s.plus}</span> <span className="text-danger">−{s.minus}</span></span>
                      {link && anchor && <Link to={link} className="text-xs font-medium text-accent-text hover:underline">в ТЗ</Link>}
                      {parentPath(s.key) && <span className="basis-full break-words text-xs text-muted">{parentPath(s.key)}</span>}
                      {s.title_from && s.title_from !== s.title && <span className="basis-full break-words text-xs text-muted">Заголовок был: {s.title_from}</span>}
                    </summary>
                    <div className="border-t border-line">
                      <Lines s={s} />
                      {s.truncated && <p className="border-t border-line px-4 py-2 text-xs text-warning">Раздел обрезан по пределу строк — полный текст в ревизиях.</p>}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
      )}
    </SpecShell>
  );
}
