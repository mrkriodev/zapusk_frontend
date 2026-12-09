import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, FileDown } from "lucide-react";
import { fmtDate, fmtNum } from "../../format";
import { fmtBytes } from "../../knowledge";
import { safeHref } from "../../runners";
import {
  catalogLabel, catalogStatus, deferredLabel, fmtDelta, gapKind, MODE, rejectLabel, rightsClass, stoppedLabel, verdict,
  type BatchCheck, type Collect, type CollectHuman, type CollectItem, type CollectMeta,
} from "../../collect";
import { Badge, Card, KV } from "../../components/ui";

/**
 * T201: раздел «Сбор» аналитика ядра. Один компонент для «Агенты» → «Запуски» → аналитик (details.collect)
 * и для /knowledge/report (collect последнего отчёта). Всё — списками: на 390 нет таблиц и скрытых дублей.
 */

function Out({ href, children, icon = "card" }: { href?: string | null; children: ReactNode; icon?: "card" | "file" }) {
  const h = safeHref(href);
  if (!h) return null;
  const I = icon === "file" ? FileDown : ExternalLink;
  return (
    <a href={h} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-6 items-center gap-1 text-accent-text hover:underline">
      <I className="h-3.5 w-3.5 shrink-0" aria-hidden /> {children}
    </a>
  );
}

function RightsBadge({ c }: { c?: string | null }) {
  if (!c) return null;
  const [l, tone, hint] = rightsClass(c);
  return <Badge tone={tone} title={hint ? `Класс прав ${l}: ${hint}` : undefined}>класс {l}</Badge>;
}

function Meta({ children }: { children: ReactNode }) {
  return <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">{children}</div>;
}

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "danger" | "warning" | "success" }) {
  const c = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : tone === "success" ? "text-success" : "text-ink";
  return (
    <div className="min-w-0 rounded-xl border border-line bg-card px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className={`tabular text-lg font-semibold ${c}`}>{value}</div>
    </div>
  );
}

function ItemRow({ it, auto }: { it: CollectItem; auto: boolean }) {
  return (
    <li className="px-4 py-3" data-testid="collect-item">
      <div className="flex flex-wrap items-start gap-2">
        {auto && it.source_id ? (
          <Link to={`/knowledge/sources/${encodeURIComponent(it.source_id)}`} className="min-w-0 flex-1 basis-56 break-words text-sm font-medium text-accent-text hover:underline">{it.title}</Link>
        ) : (
          <span className="min-w-0 flex-1 basis-56 break-words text-sm font-medium text-ink">{it.title}</span>
        )}
        <RightsBadge c={it.rights_class} />
      </div>
      <Meta>
        <span>{catalogLabel(it.catalog)}</span>
        {it.license && <span className="[overflow-wrap:anywhere]">{it.license}</span>}
        {it.section && <span>раздел: {it.section}</span>}
        {it.pages != null && <span className="tabular">{fmtNum(it.pages)} стр.</span>}
        {it.size != null && <span className="tabular">{fmtBytes(it.size)}</span>}
        {it.lre && <span>ЖРД</span>}
        {it.gap?.label && <span className="[overflow-wrap:anywhere]">пробел: {it.gap.label}</span>}
      </Meta>
      {it.file_checked === false && (
        <p className="mt-1 break-words text-xs text-muted" data-testid="collect-deferred">
          Файл не скачивался, проверен по HEAD{it.head_status === "head_not_supported" ? " (сайт не отвечает на HEAD, размер неизвестен)" : it.content_type ? ` (${it.content_type})` : ""}.
          {!!it.deferred_checks?.length && <> В «Авто» перед загрузкой: {it.deferred_checks.map(deferredLabel).join(", ")}.</>}
        </p>
      )}
      <Meta>
        <Out href={it.card_url}>Карточка в каталоге</Out>
        <Out href={it.file_url} icon="file">Файл</Out>
      </Meta>
    </li>
  );
}

function HumanRow({ h }: { h: CollectHuman }) {
  return (
    <li className="px-4 py-3" data-testid="collect-human">
      <div className="flex flex-wrap items-start gap-2">
        <span className="min-w-0 flex-1 basis-56 break-words text-sm font-medium text-ink">{h.title}</span>
        <RightsBadge c={h.rights_class} />
      </div>
      <p className="mt-1 break-words text-sm text-warning">{h.reason}</p>
      <Meta>
        <span>{catalogLabel(h.catalog)}</span>
        {h.year && <span className="tabular">{h.year}</span>}
        {h.license && <span className="[overflow-wrap:anywhere]">{h.license}</span>}
        {h.gap?.label && <span className="[overflow-wrap:anywhere]">пробел: {h.gap.label}</span>}
      </Meta>
      <Meta>
        <Out href={h.card_url}>Карточка в каталоге</Out>
        <Out href={h.file_url} icon="file">Файл</Out>
      </Meta>
    </li>
  );
}

function CheckRow({ ch }: { ch: BatchCheck }) {
  const [l, tone] = verdict(ch.verdict);
  const per = (ch.per_source ?? []).filter((p) => p.title || p.delta_hit_at_k != null || p.delta_mrr != null || p.status);
  return (
    <li className="px-4 py-3" data-testid="collect-check">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 basis-48 break-all font-mono text-xs text-ink-2">{ch.batch_id}</span>
        <Badge tone={tone}>{l}</Badge>
      </div>
      <Meta>
        {ch.sources != null && <span className="tabular">источников: {fmtNum(ch.sources)}</span>}
        {ch.total_delta_hit_at_k != null && <span className="tabular">hit@5 по пачке: <b className={ch.total_delta_hit_at_k < 0 ? "text-danger" : "text-ink"}>{fmtDelta(ch.total_delta_hit_at_k)}</b></span>}
        {ch.total_delta_mrr != null && <span className="tabular">MRR по пачке: <b className={ch.total_delta_mrr < 0 ? "text-danger" : "text-ink"}>{fmtDelta(ch.total_delta_mrr)}</b></span>}
        {!!(ch.disabled?.length ?? ch.disabled_count) && <span className="font-medium text-danger">отключено: {fmtNum(ch.disabled?.length ?? ch.disabled_count)}</span>}
      </Meta>
      {!!ch.reasons?.length && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
          {ch.reasons.map((r) => <li key={r} className="break-words">{r}</li>)}
        </ul>
      )}
      {per.length > 0 && (
        <details className="mt-1.5 text-sm">
          <summary className="cursor-pointer text-accent-text">Дельты по источникам ({per.length})</summary>
          <ul className="mt-1 space-y-1">
            {per.map((p) => {
              const off = ch.disabled?.includes(String(p.source_id));
              return (
                <li key={p.source_id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <Link to={`/knowledge/sources/${encodeURIComponent(p.source_id)}`} className="min-w-0 flex-1 basis-48 break-words text-accent-text hover:underline">{p.title || p.source_id}</Link>
                  <span className="tabular text-xs text-muted">hit@5 <b className={(p.delta_hit_at_k ?? 0) < 0 ? "text-danger" : "text-ink"}>{fmtDelta(p.delta_hit_at_k)}</b> · MRR <b className={(p.delta_mrr ?? 0) < 0 ? "text-danger" : "text-ink"}>{fmtDelta(p.delta_mrr)}</b></span>
                  {off ? <Badge tone="danger">отключён</Badge> : p.status && !p.delta_hit_at_k && p.status.startsWith("error") ? <Badge tone="danger">{p.status}</Badge> : null}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </li>
  );
}

const EMPTY = "px-4 py-6 text-center text-sm text-muted";

/** summary_only: сводка прошлого запуска, пока догружается полный раздел (note — «Загружаем…» или ошибка) */
export function CollectSection({ c, title = "Сбор", actions, note }: { c: Collect | null | undefined; title?: string; actions?: ReactNode; note?: ReactNode }) {
  if (!c) return null;
  if (c.error) {
    return (
      <section className="mt-6" data-testid="collect-section" aria-label={title}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {actions && <div className="w-full sm:ml-auto sm:w-auto">{actions}</div>}
        </div>
        <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
          «Сбор» не выполнен: <span className="break-words">{c.error}</span>
        </div>
      </section>
    );
  }
  const auto = c.mode === "auto";
  if (c.summary_only) {
    const checks = c.checks ?? [];
    const rb = checks.filter((x) => x.verdict === "rolled_back" || x.verdict === "rollback_needed").length;
    return (
      <section className="mt-6" data-testid="collect-section" data-summary="1" aria-label={title}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <Badge tone={auto ? "accent" : "neutral"}>режим «{MODE[c.mode ?? ""] ?? c.mode ?? "—"}»</Badge>
          {c.stopped && <span className="min-w-0 break-words text-sm font-medium text-warning">стоп: {stoppedLabel(c.stopped)}</span>}
          {rb > 0 && <Badge tone="danger">откатов: {rb}</Badge>}
          {c.batch_id && <span className="min-w-0 break-all font-mono text-xs text-muted">{c.batch_id}</span>}
          {actions && <div className="w-full sm:ml-auto sm:w-auto">{actions}</div>}
        </div>
        {note && <div className="mb-3 text-sm text-muted" data-testid="collect-note">{note}</div>}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" data-testid="collect-stats">
          <Stat label="Найдено" value={fmtNum(c.found ?? 0)} />
          <Stat label={auto ? "Загружено" : "Подготовлено"} value={fmtNum((auto ? c.uploaded_count : c.prepared_count) ?? 0)} />
          <Stat label="Для человека" value={fmtNum(c.human_count ?? 0)} tone={c.human_count ? "warning" : undefined} />
          <Stat label="Отклонено" value={fmtNum(c.rejected_count ?? 0)} />
          <Stat label="Дублей" value={fmtNum(c.duplicates ?? 0)} />
          <Stat label="Ошибок каталогов" value={fmtNum(c.errors_count ?? 0)} tone={c.errors_count ? "danger" : undefined} />
        </div>
        {checks.length > 0 && (
          <Card title={`Проверки пачек (${checks.length})`} bodyClassName="">
            <ul className="divide-y divide-line" data-testid="collect-checks">{checks.map((ch) => <CheckRow key={ch.batch_id} ch={ch} />)}</ul>
          </Card>
        )}
      </section>
    );
  }
  const done = (auto ? c.uploaded : c.prepared) ?? [];
  const human = c.human ?? [];
  const rejected = Object.entries(c.rejected ?? {}).sort((a, b) => b[1] - a[1]);
  const rejTotal = rejected.reduce((s, [, n]) => s + n, 0);
  const checks = c.checks ?? [];
  const gaps = c.gaps ?? [];
  const lim = c.limits ?? {};
  const cats = Object.entries(lim.catalog_status ?? {});
  const hosts = Object.entries(c.hosts ?? {}).sort((a, b) => b[1] - a[1]);
  const errors = c.errors ?? [];
  const rollbacks = checks.filter((x) => x.verdict === "rolled_back" || x.verdict === "rollback_needed").length;
  return (
    <section className="mt-6" data-testid="collect-section" aria-label={title}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        <Badge tone={auto ? "accent" : "neutral"}>режим «{MODE[c.mode ?? ""] ?? c.mode ?? "—"}»</Badge>
        {c.stopped && <span className="min-w-0 break-words text-sm font-medium text-warning">стоп: {stoppedLabel(c.stopped)}</span>}
        {rollbacks > 0 && <Badge tone="danger">откатов: {rollbacks}</Badge>}
        {c.batch_id && <span className="min-w-0 break-all font-mono text-xs text-muted">{c.batch_id}</span>}
        {actions && <div className="w-full sm:ml-auto sm:w-auto">{actions}</div>}
      </div>
      {!auto && <p className="mb-3 text-sm text-muted">В «Подготовке» агент ничего не загружает: показывает, что загрузил бы. Загружает режим «Авто».</p>}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" data-testid="collect-stats">
        <Stat label="Пробелов" value={fmtNum(gaps.length)} />
        <Stat label="Найдено" value={fmtNum(c.found ?? 0)} />
        <Stat label={auto ? "Загружено" : "Подготовлено"} value={fmtNum(done.length)} tone={done.length ? "success" : undefined} />
        <Stat label="Для человека" value={fmtNum(human.length)} tone={human.length ? "warning" : undefined} />
        <Stat label="Отклонено" value={fmtNum(rejTotal)} />
        <Stat label="Дублей" value={fmtNum(c.duplicates ?? 0)} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
        <div className="min-w-0 space-y-4">
          <Card title={`${auto ? "Загружено" : "Подготовлено"} (${done.length})`} bodyClassName="">
            {done.length ? (
              <ul className="divide-y divide-line" data-testid="collect-done">{done.map((it, i) => <ItemRow key={`${it.catalog}-${it.catalog_id ?? i}`} it={it} auto={auto} />)}</ul>
            ) : (
              <p className={EMPTY}>{auto ? "В этом запуске ничего не загружено" : "Подходящих источников не нашлось"}</p>
            )}
          </Card>
          <Card title={`Кандидаты для человека (${human.length})`} bodyClassName="">
            {human.length ? (
              <ul className="divide-y divide-line" data-testid="collect-human-list">{human.map((h, i) => <HumanRow key={h.card_url ?? i} h={h} />)}</ul>
            ) : (
              <p className={EMPTY}>Нет: всё решилось правилами</p>
            )}
          </Card>
          <Card title={`Проверки пачек (${checks.length})`} bodyClassName="">
            {checks.length ? (
              <>
                <p className="border-b border-line px-4 py-2 text-xs text-muted">Если hit@5 или MRR падает больше чем на {fmtDelta(lim.max_drop ?? 0.02).replace("+", "")}, источники пачки отключаются (в «Авто»).</p>
                <ul className="divide-y divide-line" data-testid="collect-checks">{checks.map((ch) => <CheckRow key={ch.batch_id} ch={ch} />)}</ul>
              </>
            ) : (
              <p className={EMPTY}>Пачек на проверку нет</p>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <Card title={`Пробелы и запросы (${gaps.length})`} bodyClassName="">
            {gaps.length ? (
              <ol className="divide-y divide-line" data-testid="collect-gaps">
                {gaps.map((g) => {
                  const qs = [...(g.queries_en ?? []), ...(g.queries_ru ?? [])];
                  return (
                    <li key={g.key} className="px-4 py-3">
                      <div className="flex flex-wrap items-start gap-2">
                        <span className="min-w-0 flex-1 basis-48 break-words text-sm font-medium text-ink">{g.label}</span>
                        <span className="tabular text-xs text-muted">взято {fmtNum(g.taken ?? 0)}</span>
                      </div>
                      <Meta>
                        <span>{gapKind(g.kind)}</span>
                        {g.domain && <span>домен: {g.domain}</span>}
                        {!!g.concepts?.length && <span className="[overflow-wrap:anywhere]">{g.concepts.join(", ")}</span>}
                      </Meta>
                      {qs.length > 0 && (
                        <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Запросы">
                          {qs.map((q) => <li key={q} className="max-w-full break-words rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-xs text-ink-2">{q}</li>)}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className={EMPTY}>Пробелов не найдено</p>
            )}
          </Card>
          <Card title={`Отказы (${rejTotal})`} bodyClassName="">
            {rejected.length ? (
              <>
                <ul className="divide-y divide-line" data-testid="collect-rejected">
                  {rejected.map(([code, n]) => {
                    const ex = (c.rejected_examples ?? []).filter((e) => e.code === code);
                    return (
                      <li key={code} className="px-4 py-2.5 text-sm">
                        <div className="flex items-baseline gap-3">
                          <span className="min-w-0 flex-1 break-words text-ink">{rejectLabel(code)}</span>
                          <span className="tabular font-medium text-ink">{fmtNum(n)}</span>
                        </div>
                        {ex.length > 0 && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-accent-text">Примеры ({ex.length})</summary>
                            <ul className="mt-1 space-y-1.5">
                              {ex.map((e, i) => (
                                <li key={i} className="text-xs">
                                  {safeHref(e.card_url) ? <Out href={e.card_url}><span className="[overflow-wrap:anywhere]">{e.title}</span></Out> : <span className="break-words text-ink">{e.title}</span>}
                                  <span className="block break-words text-muted">{catalogLabel(e.catalog)} · {e.message}</span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className={EMPTY}>Отказов нет</p>
            )}
          </Card>
          <Card title="Лимиты и каталоги">
            <div data-testid="collect-limits">
              <KV
                items={[
                  ["За сутки загружено", c.day ? `${fmtNum(c.day.uploaded_24h)} из ${fmtNum(lim.daily)}` : `лимит ${fmtNum(lim.daily)}`],
                  ["Объём за сутки", c.day ? `${fmtNum(c.day.mb_24h)} из ${fmtNum(lim.daily_mb)} МБ` : `лимит ${fmtNum(lim.daily_mb)} МБ`],
                  ["Файл не больше", `${fmtNum(lim.file_max_mb)} МБ`],
                  ["Порог отката", `hit@5 / MRR ${fmtDelta(-(lim.max_drop ?? 0.02))}`],
                  ["Частота запросов", `1 в ${fmtNum(lim.rate_per_host_s)} с на каталог${lim.rate_arxiv_s ? `, arXiv — 1 в ${fmtNum(lim.rate_arxiv_s)} с` : ""}`],
                  ["Стоп после ошибок подряд", fmtNum(lim.errors_in_row_stop)],
                  ["Сервер в РФ (ЖРД)", lim.rf_server ? "да" : "нет — материалы по ЖРД идут человеку"],
                  ["Запросов к каталогам", fmtNum(c.requests ?? 0)],
                ]}
              />
              {cats.length > 0 && (
                <>
                  <div className="mt-4 text-xs text-muted">Каталоги</div>
                  <ul className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-2" data-testid="collect-catalogs">
                    {cats.map(([k, s]) => {
                      const [l, tone] = catalogStatus(s);
                      return (
                        <li key={k} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 break-words text-ink">{catalogLabel(k)}</span>
                          <Badge tone={tone}>{l}</Badge>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {hosts.length > 0 && (
                <>
                  <div className="mt-4 text-xs text-muted">Сайты, куда ходил агент</div>
                  <ul className="mt-1 flex flex-wrap gap-1" data-testid="collect-hosts">
                    {hosts.map(([h, n]) => <li key={h} className="max-w-full break-all rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-xs text-ink-2">{h} · {fmtNum(n)}</li>)}
                  </ul>
                </>
              )}
              {errors.length > 0 && (
                <>
                  <div className="mt-4 text-xs text-muted">Ошибки каталогов ({errors.length})</div>
                  <ul className="mt-1 space-y-1 text-xs" data-testid="collect-errors">
                    {errors.map((e, i) => (
                      <li key={i} className="break-words text-ink-2">
                        <span className="font-mono text-danger">{e.code}</span>
                        {(e.catalog || e.host) && <span className="text-muted"> · {[e.catalog && catalogLabel(e.catalog), e.host].filter(Boolean).join(" · ")}</span>}
                        {e.message && <span> — {e.message}</span>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

/** Карточка «Сбора» в источнике (knowledge_sources.collect_meta) */
export function CollectSourceBlock({ m }: { m: CollectMeta }) {
  const exp = m.export_control || "—";
  const clean = exp.startsWith("нет пометок");
  return (
    <div data-testid="source-collect">
      <KV
        items={[
          ["Каталог", <span key="c">{catalogLabel(m.catalog)}{m.catalog_id && <span className="ml-1 break-all font-mono text-xs text-muted">{m.catalog_id}</span>}</span>],
          ["Класс прав", m.rights_class ? <span key="r" className="inline-flex flex-wrap items-center gap-1.5"><RightsBadge c={m.rights_class} />{m.rights_reason && <span className="text-xs text-muted">{m.rights_reason}</span>}</span> : "—"],
          ["Лицензия", <span key="l" className="[overflow-wrap:anywhere]">{m.license || "—"}</span>],
          ["Экспортный контроль", <span key="e" className={clean ? "text-success" : "text-danger"}>{exp}</span>],
          ["Карточка в каталоге", safeHref(m.card_url) ? <Out key="cu" href={m.card_url}><span className="break-all">{m.card_url}</span></Out> : "—"],
          ["Файл", safeHref(m.file_url) ? <Out key="fu" href={m.file_url} icon="file"><span className="break-all">{m.file_url}</span></Out> : "—"],
          ["Пробел", m.gap?.label ? <span key="g">{m.gap.label}<span className="block text-xs text-muted">{gapKind(m.gap.kind)}{m.gap.domain ? ` · ${m.gap.domain}` : ""}</span></span> : "—"],
          ["Запрос", m.query ? <span key="q" className="break-words font-mono text-xs">{m.query}</span> : "—"],
          ["Раздел", m.section || "—"],
          ["Страниц", fmtNum(m.pages)],
          ["Пачка", m.batch_id ? <span key="b" className="break-all font-mono text-xs">{m.batch_id}</span> : "—"],
          ...(m.doi ? ([["DOI", <span key="d" className="break-all font-mono text-xs">{m.doi}</span>]] as [string, ReactNode][]) : []),
          ...(m.lre_group ? ([["ЖРД", "да — обработан на сервере в РФ"]] as [string, ReactNode][]) : []),
          ...(m.checked_at ? ([["Проверено", fmtDate(m.checked_at)]] as [string, ReactNode][]) : []),
        ]}
      />
    </div>
  );
}
