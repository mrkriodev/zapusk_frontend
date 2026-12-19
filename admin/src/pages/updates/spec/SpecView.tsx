import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useHref, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, History, ListTree, Sparkles } from "lucide-react";
import { useApi } from "../../../useApi";
import { fmtDateTime } from "../../../format";
import SearchInput from "../../../components/SearchInput";
import { Empty, ErrorBox, Spinner } from "../../../components/ui";
import { SPEC_PATH, pointsText, specRevisionPath, versionLabel, type SpecDoc } from "../../../spec";
import { SEARCH_MIN, indexSpec, pageAnchors, parseBlocks, searchSpec, type SpecIndex, type TocItem } from "./parse";
import { SpecMarkdown } from "./SpecMarkdown";
import { SpecMeta, SpecShell } from "./Shell";

type Node = TocItem & { children: TocItem[] };

/** Дерево оглавления: # и ## — верхний уровень, ### — вложенные (под # — история изменений) */
function tocTree(toc: TocItem[]): Node[] {
  const out: Node[] = [];
  for (const t of toc) {
    if (t.level <= 2 || !out.length) out.push({ ...t, children: [] });
    else out[out.length - 1].children.push(t);
  }
  return out;
}

function Toc({ index, page, anchor, go }: { index: SpecIndex; page: number; anchor: string | null; go: (a: string) => void }) {
  const tree = useMemo(() => tocTree(index.toc), [index]);
  const activeNode = tree.findIndex((n) => n.page === page || n.children.some((c) => c.page === page));
  const activeId = (anchor && index.toc.find((t) => t.id === anchor && t.page === page)?.id) || index.toc.find((t) => t.page === page)?.id;
  // Ручное раскрытие/сворачивание; по умолчанию раскрыт узел текущей страницы
  const [override, setOverride] = useState<Record<number, boolean>>({});
  const itemCls = (active: boolean) =>
    `block w-full rounded-lg px-2 py-1.5 text-left text-[13px] leading-snug transition-colors ${active ? "bg-accent-soft font-medium text-accent-text" : "text-ink-2 hover:bg-panel-2 hover:text-ink"}`;
  return (
    <ul data-testid="spec-toc" className="space-y-0.5">
      {tree.map((n, i) => {
        const expanded = n.children.length > 0 && (override[i] ?? i === activeNode);
        return (
          <li key={n.id}>
            <div className="flex items-start gap-0.5">
              {n.children.length > 0 ? (
                <button type="button" onClick={() => setOverride((o) => ({ ...o, [i]: !expanded }))} aria-expanded={expanded} aria-label={expanded ? "Свернуть" : "Развернуть"} className="mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted hover:bg-panel-2 hover:text-ink">
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "" : "-rotate-90"}`} />
                </button>
              ) : (
                <span className="w-6 shrink-0" />
              )}
              <a href={`#${n.id}`} onClick={(e) => (e.preventDefault(), go(n.id))} className={`${itemCls(n.id === activeId)} ${n.level === 1 && n.id !== activeId ? "font-semibold text-ink" : ""}`} aria-current={n.id === activeId ? "true" : undefined}>
                {n.title}
                {n.level === 1 && n.children.length > 0 && <span className="ml-1 text-xs font-normal text-muted">· история, {n.children.length}</span>}
              </a>
            </div>
            {expanded && (
              <ul className="ml-6 mt-0.5 space-y-0.5 border-l border-line pl-2">
                {n.children.map((c) => (
                  <li key={c.id}>
                    <a href={`#${c.id}`} onClick={(e) => (e.preventDefault(), go(c.id))} className={itemCls(c.id === activeId)} aria-current={c.id === activeId ? "true" : undefined}>
                      {c.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function SpecView() {
  const [params, setParams] = useSearchParams();
  const rev = params.get("rev") || "";
  const anchor = params.get("s");
  const q = params.get("q") ?? "";
  const hit = params.get("hit");
  const { data, error, loading, reload } = useApi<SpecDoc>(rev ? specRevisionPath(rev) : SPEC_PATH);
  const revision = data?.revision ?? null;
  const md = revision?.content_md ?? "";
  const index = useMemo(() => (md ? indexSpec(md, revision?.toc) : null), [md, revision?.toc]);

  const [query, setQuery] = useState(q);
  // Адрес сменился снаружи (назад/вперёд) — поле поиска следует за ним
  const [seenQ, setSeenQ] = useState(q);
  if (seenQ !== q) {
    setSeenQ(q);
    setQuery(q);
  }
  useEffect(() => {
    if (query === q) return;
    const t = setTimeout(() => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (query.trim()) next.set("q", query);
        else next.delete("q");
        next.delete("hit");
        return next;
      }, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [query, q, setParams]);
  const results = useMemo(() => (index ? searchSpec(index, q) : { hits: [], total: 0 }), [index, q]);
  const searching = q.trim().length >= SEARCH_MIN;

  const pageIdx = index ? Math.max(0, Math.min(index.pages.length - 1, (anchor ? index.pageOf.get(anchor) : undefined) ?? 0)) : 0;
  const page = index?.pages[pageIdx];
  const blocks = useMemo(() => (page ? parseBlocks(page.lines, pageAnchors(page)) : []), [page]);

  const [tocOpen, setTocOpen] = useState(false);
  const base = useHref("/updates/spec");
  const anchorHref = useCallback((a: string) => `${base}?${new URLSearchParams({ ...(rev ? { rev } : {}), s: a }).toString()}`, [base, rev]);
  const go = useCallback(
    (a: string, nth?: number) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("s", a);
        if (nth !== undefined) next.set("hit", String(nth));
        else next.delete("hit");
        return next;
      });
      setTocOpen(false);
    },
    [setParams],
  );

  // Прокрутка к якорю или к n-му совпадению на странице
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!page) return;
    const id = requestAnimationFrame(() => {
      const root = bodyRef.current;
      if (!root) return;
      root.querySelectorAll("mark[data-current]").forEach((m) => m.removeAttribute("data-current"));
      let el: Element | null = null;
      if (hit !== null && searching) {
        el = root.querySelectorAll("mark[data-hit]")[Number(hit)] ?? null;
        el?.setAttribute("data-current", "");
      }
      if (!el && anchor && anchor !== page.id) el = document.getElementById(anchor);
      if (el) el.scrollIntoView({ block: hit !== null ? "center" : "start" });
      else if (anchor) root.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(id);
  }, [page, anchor, hit, searching, blocks]);

  if (error && !data) return <SpecShell><ErrorBox error={error} onRetry={reload} /></SpecShell>;
  if (!data) return <SpecShell><Spinner label="Загрузка ТЗ…" /></SpecShell>;

  const prev = index && pageIdx > 0 ? index.pages[pageIdx - 1] : null;
  const next = index && pageIdx < index.pages.length - 1 ? index.pages[pageIdx + 1] : null;
  const latest = revision?.changes?.[0];
  const current = page ? index!.toc.find((t) => t.id === anchor && t.page === pageIdx) ?? index!.toc.find((t) => t.page === pageIdx) : null;

  return (
    <SpecShell>
      <SpecMeta revision={revision} sync={data.sync} onSynced={reload} viewingOld={!!rev && !revision?.is_current} />
      {rev && revision && !revision.is_current && (
        <div role="status" data-testid="spec-old-revision" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <History className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">Открыта ревизия {versionLabel(revision)} от {fmtDateTime(revision.gist_updated_at)} — не текущая.</span>
          <Link to={`/updates/spec/diff?from=${encodeURIComponent(revision.short)}`} className="font-medium underline underline-offset-2">Сравнить с текущей</Link>
          <Link to="/updates/spec" className="font-medium underline underline-offset-2">К текущей</Link>
        </div>
      )}
      {!revision || !index || !page ? (
        <div className="rounded-2xl border border-line bg-card">
          <Empty>ТЗ ещё не загружено. Последняя попытка синхронизации: {fmtDateTime(data.sync.checked_at)}.</Empty>
        </div>
      ) : (
        <div className={`grid gap-4 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)] ${loading ? "opacity-70" : ""}`}>
          <aside className="min-w-0 lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:self-start">
            <SearchInput value={query} onChange={setQuery} placeholder="Поиск по тексту ТЗ" className="w-full" />
            {latest && !searching && (
              <a href={anchorHref(latest.anchor)} onClick={(e) => (e.preventDefault(), go(latest.anchor))} className="mt-2 flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-[13px] font-medium text-accent-text hover:underline">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden /> Изменения в версии {latest.version} · {pointsText(latest.items.length)}
              </a>
            )}
            {searching ? (
              <div data-testid="spec-search-results" className="thin-scroll mt-2 max-h-[50vh] min-h-0 overflow-y-auto rounded-2xl border border-line bg-card p-2 lg:max-h-none lg:flex-1">
                <p className="px-2 py-1 text-xs text-muted" role="status">
                  {results.total ? `Найдено совпадений: ${results.total.toLocaleString("ru-RU")}` : "Ничего не найдено"}
                  {results.total > results.hits.length && ` · показаны первые ${results.hits.length}`}
                </p>
                <ul className="space-y-0.5">
                  {results.hits.map((h, i) => {
                    const active = pageIdx === h.page && hit === String(h.nth);
                    return (
                      <li key={i}>
                        <button type="button" onClick={() => go(h.anchor, h.nth)} className={`block w-full rounded-lg px-2 py-1.5 text-left text-[13px] leading-snug ${active ? "bg-accent-soft" : "hover:bg-panel-2"}`}>
                          <span className="block truncate text-xs font-medium text-muted">{h.section}</span>
                          <span className="text-ink-2 [overflow-wrap:anywhere]">
                            {h.before}
                            <mark className="rounded-sm bg-warning-soft px-px text-ink">{h.match}</mark>
                            {h.after}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <>
                <button type="button" onClick={() => setTocOpen((v) => !v)} aria-expanded={tocOpen} aria-controls="spec-toc-panel" data-testid="spec-toc-toggle" className="mt-2 flex w-full items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-left text-sm lg:hidden">
                  <ListTree className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="shrink-0 font-medium text-ink">Оглавление</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{current?.title}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${tocOpen ? "rotate-180" : ""}`} />
                </button>
                <nav id="spec-toc-panel" aria-label="Оглавление ТЗ" className={`thin-scroll mt-2 min-h-0 overflow-y-auto rounded-2xl border border-line bg-card p-2 max-lg:max-h-[60vh] lg:block lg:flex-1 ${tocOpen ? "block" : "hidden"}`}>
                  <Toc index={index} page={pageIdx} anchor={anchor} go={go} />
                </nav>
              </>
            )}
          </aside>

          <article ref={bodyRef} className="min-w-0 scroll-mt-24 rounded-2xl border border-line bg-card p-4 sm:p-6" aria-label={page.title}>
            <SpecMarkdown blocks={blocks} highlight={searching ? q : ""} onAnchor={go} anchorHref={anchorHref} />
            <nav aria-label="Соседние разделы" className="mt-8 grid gap-2 border-t border-line pt-4 sm:grid-cols-2">
              {prev ? (
                <button type="button" onClick={() => go(prev.id)} className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-ink-2 ring-1 ring-line hover:bg-panel-2">
                  <ChevronLeft className="h-4 w-4 shrink-0" /> <span className="truncate">{prev.title}</span>
                </button>
              ) : <span />}
              {next && (
                <button type="button" onClick={() => go(next.id)} data-testid="spec-next" className="flex min-w-0 items-center justify-end gap-2 rounded-xl px-3 py-2 text-right text-sm text-ink-2 ring-1 ring-line hover:bg-panel-2 sm:col-start-2">
                  <span className="truncate">{next.title}</span> <ChevronRight className="h-4 w-4 shrink-0" />
                </button>
              )}
            </nav>
          </article>
        </div>
      )}
    </SpecShell>
  );
}
