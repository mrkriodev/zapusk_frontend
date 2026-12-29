import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import { AlertTriangle, Check, Download, ExternalLink, RefreshCw, ScanText } from "lucide-react";
import { api, ApiError } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { canAccess } from "../../roles";
import { fmtDate, fmtDateTime, fmtNum } from "../../format";
import BackLink from "../../components/BackLink";
import ReasonModal from "../../components/ReasonModal";
import { Badge, Button, Card, ErrorBox, Field, KV, Modal, PageHeader, Spinner, td } from "../../components/ui";
import { parseBlocks } from "../../../../src/spravochnik/blocks";
import { Markdown, Tex } from "../../../../src/spravochnik/markdown";
import {
  actorLabel,
  canDecideDraft,
  conditionsText,
  excludedText,
  exportDraft,
  isFlagged,
  LAB_RESULT,
  loadClosed,
  markDraftsDisabled,
  pagesText,
  ROW_STATUS_SHORT,
  ROW_STATUS_TONE,
  saveClosed,
  SD_BASE,
  stripFrontmatter,
  summaryText,
  useDraftsAccess,
  type SdDraft,
  type SdRow,
} from "../../spravochnikDrafts";
import { KnowledgeTabs } from "./common";
import { DraftStatusBadge } from "./Drafts";

const NOTE_MAX = 2000;

function Value({ r }: { r: SdRow }) {
  if (r.kind === "formula") return <Tex tex={r.display_value} />;
  return (
    <span className="tabular break-words">
      {r.display_value}
      {r.display_unit && <span className="text-ink-2"> {r.display_unit}</span>}
    </span>
  );
}

function Sources({ r }: { r: SdRow }) {
  if (!r.values.length) return <span className="text-muted">—</span>;
  return (
    <ul className="space-y-1">
      {r.values.map((v, i) => {
        const pages = pagesText(v);
        const title = v.source_title || "источник";
        return (
          <li key={`${v.source_id}-${i}`} className="break-words text-sm">
            {v.source_url ? (
              <a href={v.source_url} target="_blank" rel="noopener noreferrer" className="text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-accent-text">
                {title}
              </a>
            ) : (
              <span className="text-ink">{title}</span>
            )}
            {pages && <span className="text-ink-2">, {pages}</span>}
            {v.from_ocr && (
              <span className="ml-1.5 inline-flex align-middle">
                <Badge tone="warning">скан</Badge>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function StatusCell({ r }: { r: SdRow }) {
  return (
    <div className="min-w-0 space-y-1">
      <Badge tone={ROW_STATUS_TONE[r.status] ?? "neutral"} title={r.status_label}>
        {ROW_STATUS_SHORT[r.status] ?? r.status}
      </Badge>
      {r.status !== "confirmed" && <div className="break-words text-xs text-ink-2">{r.status_label.replace(/^\[|\]$/g, "")}</div>}
      {r.kind === "formula" && !r.in_calc && (
        <div>
          <Badge tone="neutral">в калькулятор не идёт</Badge>
        </div>
      )}
      {r.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
          {r.notes.map((n, i) => (
            <li key={i} className="break-words">
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LabBadge({ r }: { r: SdRow }) {
  if (!r.lab) return <Badge tone="neutral">ждёт проверки</Badge>;
  const [label, tone] = LAB_RESULT[r.lab.result] ?? [r.lab.label, "neutral" as const];
  return <Badge tone={tone}>{r.lab.label || label}</Badge>;
}

function Remarks({ items, className = "" }: { items: string[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={`list-disc space-y-0.5 pl-4 text-xs text-ink-2 ${className}`}>
      {items.map((x, i) => (
        <li key={i} className="break-words">
          {x}
        </li>
      ))}
    </ul>
  );
}

function CloseBox({ r, closed, missing, onToggle }: { r: SdRow; closed: boolean; missing: boolean; onToggle: () => void }) {
  const tone = closed ? "bg-success-soft text-success ring-success/30" : missing ? "bg-danger-soft text-danger ring-danger/40" : "bg-warning-soft text-warning ring-warning/30";
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2 rounded-2xl px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${tone}`}>
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--color-accent)]" checked={closed} onChange={onToggle} aria-label={`Строка «${rowName(r)}»: просмотрено, закрываю`} />
      <span>просмотрено, закрываю</span>
    </label>
  );
}

const rowName = (r: SdRow) => `${r.quantity}${r.material_name ? `, ${r.material_name}` : ""}`;

/** После одобрения: кто и когда закрыл помеченную строку */
function ClosedBy({ r }: { r: SdRow }) {
  return (
    <div className="text-xs text-ink-2">
      <div className="inline-flex items-center gap-1 font-medium text-success">
        <Check className="h-3.5 w-3.5" /> закрыта
      </div>
      <div className="break-words">{r.closed_by}</div>
      {r.closed_at && <div className="tabular whitespace-nowrap text-muted">{fmtDateTime(r.closed_at)}</div>}
    </div>
  );
}

type RowMarks = { closed: Set<string>; missing: Set<string>; canClose: boolean; onToggle: (id: string) => void };

function CloseCell({ r, m }: { r: SdRow; m: RowMarks }) {
  if (m.canClose && isFlagged(r)) return <CloseBox r={r} closed={m.closed.has(r.id)} missing={m.missing.has(r.id)} onToggle={() => m.onToggle(r.id)} />;
  if (r.closed_by) return <ClosedBy r={r} />;
  return null;
}

const rowTone = (r: SdRow, m: RowMarks) =>
  m.canClose && m.missing.has(r.id) && !m.closed.has(r.id) ? "bg-danger-soft/50" : m.canClose && isFlagged(r) && !m.closed.has(r.id) ? "bg-warning-soft/40" : "";

function FactsTable({ rows, m }: { rows: SdRow[]; m: RowMarks }) {
  const decisionCol = m.canClose || rows.some((r) => r.closed_by);
  const head = ["Величина", "Материал", "Условия", "Значение", "Источники", "Статус и пометки", "Проверка", ...(decisionCol ? ["Решение"] : [])];
  return (
    <>
      <div className="thin-scroll hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[1000px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-panel text-left text-xs font-medium text-muted">
              {head.map((h) => (
                <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          {rows.map((r) => {
            const remarks = r.lab?.remarks ?? [];
            const cell = "px-3 py-3 align-top text-ink";
            return (
              <tbody key={r.id} data-row={r.id} className={`border-b border-line last:border-b-0 ${rowTone(r, m)}`}>
                <tr>
                  <td className={`${cell} max-w-[180px] break-words font-medium`}>{r.quantity}</td>
                  <td className={`${cell} max-w-[160px] break-words text-ink-2`}>{r.material_name || "—"}</td>
                  <td className={`${cell} max-w-[150px] break-words text-ink-2`}>{conditionsText(r)}</td>
                  <td className={`${cell} max-w-[220px]`}>
                    <Value r={r} />
                  </td>
                  <td className={`${cell} max-w-[260px]`}>
                    <Sources r={r} />
                  </td>
                  <td className={`${cell} max-w-[260px]`}>
                    <StatusCell r={r} />
                  </td>
                  <td className={cell}>
                    <LabBadge r={r} />
                  </td>
                  {decisionCol && <td className={`${cell} w-[150px] min-w-[150px]`}>{m.canClose && isFlagged(r) || r.closed_by ? <CloseCell r={r} m={m} /> : <span className="text-xs text-muted">—</span>}</td>}
                </tr>
                {remarks.length > 0 && (
                  <tr>
                    <td colSpan={head.length} className="px-3 pb-3 pt-0">
                      <div className="rounded-xl bg-panel px-3 py-2">
                        <div className="text-xs font-medium text-ink-2">Замечания ИИ-инженера Лаборатории</div>
                        <Remarks items={remarks} className="mt-1" />
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
      <ul className="divide-y divide-line xl:hidden">
        {rows.map((r) => {
          return (
            <li key={r.id} data-row={r.id} className={`px-4 py-3 ${rowTone(r, m)}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words font-medium text-ink">{r.quantity}</div>
                  {(r.material_name || conditionsText(r) !== "—") && (
                    <div className="break-words text-xs text-muted">{[r.material_name, conditionsText(r)].filter((x) => x && x !== "—").join(" · ")}</div>
                  )}
                </div>
                <LabBadge r={r} />
              </div>
              <div className="mt-2 max-w-full overflow-x-auto text-ink">
                <Value r={r} />
              </div>
              <div className="mt-2">
                <Sources r={r} />
              </div>
              <div className="mt-2">
                <StatusCell r={r} />
              </div>
              {(r.lab?.remarks.length ?? 0) > 0 && (
                <div className="mt-2 rounded-xl bg-panel px-3 py-2">
                  <div className="text-xs font-medium text-ink-2">Замечания ИИ-инженера Лаборатории</div>
                  <Remarks items={r.lab?.remarks ?? []} className="mt-1" />
                </div>
              )}
              {((m.canClose && isFlagged(r)) || r.closed_by) && (
                <div className="mt-2">
                  <CloseCell r={r} m={m} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LabBlock({ d }: { d: SdDraft }) {
  if (!d.lab_check) {
    return (
      <Card title="Проверка ИИ-инженера Лаборатории" className="mb-4">
        <p className="text-sm text-ink-2">Ждёт проверки ИИ-инженера Лаборатории. Одобрить черновик можно после неё.</p>
      </Card>
    );
  }
  const s = d.lab_check.summary;
  const text = d.lab_check.text_remarks ?? [];
  const calc = d.lab_check.calc_remarks ?? [];
  return (
    <Card title="Проверка ИИ-инженера Лаборатории" className="mb-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="success">сошлось: {fmtNum(s?.ok ?? 0)}</Badge>
        <Badge tone={(s?.fail ?? 0) > 0 ? "danger" : "neutral"}>не сошлось: {fmtNum(s?.fail ?? 0)}</Badge>
        <Badge tone="neutral">проверить не могу: {fmtNum(s?.unknown ?? 0)}</Badge>
      </div>
      <p className="mt-2 break-words text-xs text-muted">Проверил: {actorLabel(d.lab_checked_by)}. Проверка агентом не снимает плашку «черновик» на сайте.</p>
      {text.length > 0 && (
        <div className="mt-3">
          <div className="text-sm font-medium text-ink">Числа в тексте не из таблицы фактов</div>
          <Remarks items={text} className="mt-1 text-sm" />
        </div>
      )}
      {calc.length > 0 && (
        <div className="mt-3">
          <div className="text-sm font-medium text-ink">Замечания по спецификации калькулятора</div>
          <Remarks items={calc} className="mt-1 text-sm" />
        </div>
      )}
    </Card>
  );
}

function TextBlock({ md }: { md: string }) {
  const [tab, setTab] = useState<"text" | "md">("text");
  const body = useMemo(() => stripFrontmatter(md), [md]);
  const blocks = useMemo(() => parseBlocks(body), [body]);
  const tabCls = (on: boolean) => `h-8 rounded-full px-3.5 text-sm font-medium transition-colors ${on ? "bg-accent-strong text-white shadow-sm" : "text-ink-2 hover:bg-panel-3 hover:text-ink"}`;
  return (
    <Card
      title="Текст"
      className="mb-4"
      actions={
        <div role="tablist" aria-label="Вид текста" className="inline-flex gap-1 rounded-[20px] bg-panel-2 p-1 ring-1 ring-inset ring-line">
          <button type="button" role="tab" aria-selected={tab === "text"} className={tabCls(tab === "text")} onClick={() => setTab("text")}>
            Текст
          </button>
          <button type="button" role="tab" aria-selected={tab === "md"} className={tabCls(tab === "md")} onClick={() => setTab("md")}>
            Markdown
          </button>
        </div>
      }
    >
      {tab === "text" ? (
        <div className="max-w-3xl break-words text-[15px]">
          <Markdown blocks={blocks} />
        </div>
      ) : (
        <pre className="thin-scroll max-h-[640px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-panel p-4 font-mono text-xs leading-relaxed text-ink" aria-label="Исходник Markdown">
          {md}
        </pre>
      )}
    </Card>
  );
}

function Details({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group mb-4 rounded-3xl border border-line bg-card">
      <summary className="cursor-pointer list-none rounded-3xl px-4 py-3 font-semibold text-ink hover:bg-panel sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="mr-2 inline-block text-muted transition-transform group-open:rotate-90">›</span>
        {title}
      </summary>
      <div className="border-t border-line px-4 py-4 sm:px-5">{children}</div>
    </details>
  );
}

function SourcesStats({ d }: { d: SdDraft }) {
  const st = d.stats ?? {};
  const ex = excludedText(st.excluded, st.excluded_labels);
  const by = Object.entries(st.by_status ?? {});
  return (
    <Details title="Источники и статистика сборки">
      <h3 className="text-sm font-semibold text-ink">Источники</h3>
      {d.sources.length === 0 ? (
        <p className="mt-1 text-sm text-muted">—</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {d.sources.map((s) => (
            <li key={s.source_id} className="break-words text-sm">
              {s.source_url ? (
                <a href={s.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent-text hover:underline">
                  {s.title || "источник"} <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                <span className="text-ink">{s.title || "источник"}</span>
              )}
              <div className="text-xs text-muted">{[s.authors, s.year, s.rights_basis && `права: ${s.rights_basis}`].filter(Boolean).join(" · ") || "—"}</div>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-4 text-sm font-semibold text-ink">Статистика</h3>
      <div className="mt-2">
        <KV
          items={[
            ["Запросов к ядру", fmtNum(st.queries)],
            ["Фрагментов", fmtNum(st.chunks)],
            ["Фрагментов без карточки источника", fmtNum(st.unknown_source)],
            ["Строк по статусам", by.length ? by.map(([k, n]) => `${ROW_STATUS_SHORT[k] ?? k} — ${fmtNum(n)}`).join(" · ") : "—"],
            ["Отброшено фрагментов", ex.length ? ex.join(" · ") : "нет"],
          ]}
        />
      </div>
    </Details>
  );
}

/** Ответ сервера на одобрение со списком строк из detail */
const detailIds = (e: ApiError, key: "remaining" | "facts"): string[] => {
  const v = e.detail?.[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
};

type DecisionProps = {
  d: SdDraft;
  flagged: SdRow[];
  closed: Set<string>;
  onDone: (d: SdDraft | null, msg?: string) => void;
  /** 409 facts_not_closed: эти строки подсветить и снять с них отметку */
  onMissing: (ids: string[]) => void;
  /** 422 facts_not_flagged / unknown_facts: снять отметку и перечитать карточку */
  onDrop: (ids: string[]) => void;
};

/** Решение человека: одобрить (после проверки и закрытия строк с needs_closing), вернуть, отклонить */
function Decision({ d, flagged, closed, onDone, onMissing, onDrop }: DecisionProps) {
  const [ask, setAsk] = useState<"approve" | "return" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const done = flagged.filter((r) => closed.has(r.id)).length;
  const left = flagged.length - done;
  const fail = d.lab_summary?.fail ?? 0;
  const canApprove = d.lab_checked && left === 0;

  const send = async (decision: "approve" | "return" | "reject", text: string | null) => {
    const body = decision === "approve" ? { decision, note: text, closed_facts: flagged.filter((r) => closed.has(r.id)).map((r) => r.id) } : { decision, note: text };
    try {
      return await api<SdDraft>(`${SD_BASE}/drafts/${d.id}/decision`, { method: "POST", body });
    } catch (e) {
      if (e instanceof ApiError && e.code === "draft_closed") {
        onDone(null, "Черновик уже решён — карточка обновлена.");
        return null;
      }
      throw e;
    }
  };

  const approve = async () => {
    setBusy(true);
    setError(null);
    setProblem(null);
    try {
      const r = await send("approve", note.trim() || null);
      setAsk(null);
      if (r) onDone(r, "Черновик одобрен. Скачайте md для PR сайта.");
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "unknown", String(e));
      const close = (msg: string) => {
        setAsk(null);
        setProblem(msg);
      };
      if (err.code === "facts_not_closed") {
        const ids = detailIds(err, "remaining");
        onMissing(ids);
        close(`Сервер не принял одобрение: не закрыто строк — ${fmtNum(ids.length)}. Они подсвечены в таблице фактов.`);
      } else if (err.code === "facts_not_flagged") {
        onDrop(detailIds(err, "facts"));
        close("Часть отмеченных строк закрывать не нужно — отметка снята, карточка обновлена. Одобрите ещё раз.");
      } else if (err.code === "unknown_facts") {
        onDrop(detailIds(err, "facts"));
        close("Таблица фактов изменилась — карточка перечитана. Проверьте отметки и одобрите ещё раз.");
      } else if (err.code === "lab_check_missing") {
        onDone(null);
        close("Проверки ИИ-инженера Лаборатории ещё нет — карточка обновлена.");
      } else {
        setError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Решение" className="mb-4">
      <p className="text-sm text-ink-2">Одобрение ничего не публикует: тема становится занятой, а md одобренного черновика можно скачать для PR сайта. После «Вернуть» или «Отклонить» тему можно собрать заново.</p>
      {flagged.length > 0 && (
        <p className={`tabular mt-2 text-sm ${left ? "text-warning" : "text-success"}`}>
          Закрыто {fmtNum(done)} из {fmtNum(flagged.length)}.{left ? " Отметьте каждую помеченную строку в таблице фактов после своей проверки." : ""}
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-2 flex gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {problem}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!canApprove} onClick={() => { setNote(""); setError(null); setAsk("approve"); }}>
          <Check className="h-4 w-4" /> Одобрить
        </Button>
        <Button onClick={() => setAsk("return")}>Вернуть</Button>
        <Button variant="danger" onClick={() => setAsk("reject")}>
          Отклонить
        </Button>
      </div>
      {!d.lab_checked && <p className="mt-2 text-xs text-muted">Одобрить можно после проверки ИИ-инженера Лаборатории.</p>}
      {d.lab_checked && left > 0 && <p className="mt-2 text-xs text-muted">Одобрить можно, когда все помеченные строки закрыты.</p>}

      {ask === "approve" && (
        <Modal
          title={fail > 0 ? "Есть строки «не сошлось». Одобрить?" : "Одобрить черновик?"}
          onClose={() => !busy && setAsk(null)}
          footer={
            <>
              <Button onClick={() => setAsk(null)} disabled={busy}>
                Отмена
              </Button>
              <Button variant="primary" onClick={approve} disabled={busy}>
                {busy ? "Выполняется…" : "Одобрить"}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-ink-2">
            {fail > 0 && (
              <p className="flex gap-2 rounded-xl bg-danger-soft px-3 py-2 text-danger">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ИИ-инженер Лаборатории не сошёлся по {fail} {fail === 1 ? "строке" : "строкам"}. Одобряйте, только если проверили сами.
              </p>
            )}
            <p>Статья не публикуется: «reviewed» и «indexable» в md остаются false, их меняет человек в PR сайта.</p>
            {flagged.length > 0 && <p>Сервер сохранит, кто и когда закрыл помеченные строки ({fmtNum(flagged.length)}).</p>}
            <Field label="Комментарий (необязательно)">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1200} className="w-full rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" />
            </Field>
            {error && <ErrorBox error={error} />}
          </div>
        </Modal>
      )}
      {(ask === "return" || ask === "reject") && (
        <ReasonModal
          title={ask === "return" ? "Вернуть черновик" : "Отклонить черновик"}
          description={ask === "return" ? "Аналитик ядра знаний соберёт тему заново с учётом причины." : "Черновик закрывается, тема снова становится свободной."}
          confirmLabel={ask === "return" ? "Вернуть" : "Отклонить"}
          danger={ask === "reject"}
          hint="Причина сохраняется в черновике и видна в карточке."
          placeholder={ask === "return" ? "Например: нужен второй независимый источник" : "Например: тема вне Справочника"}
          onSubmit={async (reason) => {
            const r = await send(ask, reason.slice(0, NOTE_MAX));
            if (r) onDone(r, ask === "return" ? "Черновик возвращён." : "Черновик отклонён.");
          }}
          onClose={() => setAsk(null)}
        />
      )}
    </Card>
  );
}

function ExportBlock({ d }: { d: SdDraft }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await exportDraft(d.id, `${d.slug}.md`);
      setPath(r.path ?? `src/spravochnik/content/${d.section}/${d.slug}.md`);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "unknown", String(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Выгрузка" className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={run} disabled={busy}>
          <Download className="h-4 w-4" /> {busy ? "Готовим…" : "Скачать md"}
        </Button>
      </div>
      {path && (
        <div className="mt-3 rounded-xl bg-panel px-3 py-2 text-sm">
          <div className="text-xs text-muted">Путь в репозитории сайта</div>
          <code className="mt-0.5 block break-all font-mono text-[13px] text-ink">{path}</code>
          <p className="mt-1 text-xs text-ink-2">Положите файл по этому пути в PR сайта. «reviewed» меняет человек в PR после своей проверки.</p>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <ErrorBox error={error} />
        </div>
      )}
    </Card>
  );
}

export default function DraftCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const { v: access, retry: retryAccess } = useDraftsAccess(me?.roles);
  const enabled = access === null ? null : access === "on";
  const { data, error, loading, reload } = useApi<SdDraft>(enabled ? `${SD_BASE}/drafts/${encodeURIComponent(id)}` : null);
  const [fresh, setFresh] = useState<{ d: SdDraft; base: SdDraft | undefined } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [closed, setClosed] = useState<Set<string>>(() => new Set(loadClosed(id)));
  const [missing, setMissing] = useState<Set<string>>(() => new Set());
  const off = error?.code === "feature_disabled";
  useEffect(() => {
    if (off) markDraftsDisabled();
  }, [off]);
  // Ответ решения показываем сразу, пока карточка перечитывается
  const d = fresh && fresh.base === data ? fresh.d : data;

  const fullCore = canAccess(me?.roles, "knowledge");
  if (access === "fail" && !off) return <ErrorBox error="Не удалось проверить раздел черновиков. Повторите позже." onRetry={retryAccess} />;
  if (enabled === false || off) return <Navigate to={fullCore ? "/knowledge" : "/"} replace />;
  if (enabled === null) return <Spinner />;

  const storeClosed = (next: Set<string>) => {
    setClosed(next);
    saveClosed(id, [...next]);
  };
  const toggle = (rid: string) => {
    const next = new Set(closed);
    if (next.has(rid)) next.delete(rid);
    else next.add(rid);
    storeClosed(next);
  };
  const markMissing = (ids: string[]) => {
    storeClosed(new Set([...closed].filter((x) => !ids.includes(x))));
    setMissing(new Set(ids));
    // Прокрутить к первой незакрытой строке (видима одна из двух раскладок таблицы)
    requestAnimationFrame(() => {
      const el = [...document.querySelectorAll<HTMLElement>("[data-row]")].find((e) => ids.includes(e.dataset.row ?? "") && e.offsetParent !== null);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  };
  const dropClosed = (ids: string[]) => {
    storeClosed(new Set([...closed].filter((x) => !ids.includes(x))));
    reload();
  };

  const decide = canDecideDraft(me?.roles);
  const back = <BackLink to="/knowledge/drafts" label="Черновики Справочника" />;

  if (error && !d) {
    return (
      <>
        <PageHeader title="Черновик Справочника" back={back} />
        <ErrorBox error={error} onRetry={reload} />
      </>
    );
  }
  if (!d) return <Spinner />;

  const flagged = d.rows.filter(isFlagged);
  const canClose = decide && d.status === "draft";
  const updated = typeof d.frontmatter?.updated === "string" ? d.frontmatter.updated : null;

  return (
    <>
      <PageHeader
        back={back}
        title={d.title}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="break-all">
              {d.section}/{d.slug}
            </span>
            <DraftStatusBadge status={d.status} />
          </span>
        }
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <KnowledgeTabs />
      <div role="note" className="mb-4 flex gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
        <ScanText className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0 break-words">
          Черновик. <code className="font-mono">reviewed: false</code>, <code className="font-mono">indexable: false</code> — проверка агентом не снимает плашку на сайте.
        </span>
      </div>
      {msg && (
        <div role="status" className="mb-4 rounded-2xl bg-success-soft px-4 py-3 text-sm text-success">
          {msg}
        </div>
      )}
      <Card className="mb-4">
        <KV
          items={[
            ["Собрал", actorLabel(d.created_by)],
            ["Создан", fmtDateTime(d.created_at)],
            ["Дата в статье", updated ? fmtDate(updated) : "—"],
            ["Факты", `подтверждено ${fmtNum(d.confirmed_count)}, с пометками ${fmtNum(d.flagged_count)}`],
            ["Проверка", d.lab_checked ? summaryText(d.lab_summary) : "ждёт проверки"],
            ...(d.decided_by
              ? ([
                  ["Решение", `${d.decided_by}${d.decided_at ? `, ${fmtDateTime(d.decided_at)}` : ""}`],
                  ["Причина", d.decision_note ? <span className="whitespace-pre-line">{d.decision_note}</span> : "—"],
                ] as [string, ReactNode][])
              : []),
          ]}
        />
      </Card>

      {decide && d.status === "draft" && (
        <Decision
          d={d}
          flagged={flagged}
          closed={closed}
          onMissing={markMissing}
          onDrop={dropClosed}
          onDone={(r, m) => {
            setMsg(m ?? null);
            setMissing(new Set());
            // Решение принято: отметки в браузере больше не нужны — кто и когда закрыл, хранит сервер
            if (r) saveClosed(id, []);
            if (r) setFresh({ d: r, base: data });
            reload();
          }}
        />
      )}
      {decide && d.status === "approved" && <ExportBlock d={d} />}

      <LabBlock d={d} />

      <Card title={`Таблица фактов · ${fmtNum(d.rows.length)}`} className="mb-4" bodyClassName="p-0">
        {canClose && flagged.length > 0 && (
          <p className="border-b border-line px-4 py-2.5 text-xs text-ink-2 sm:px-5">
            Помеченные строки — не сошлось в двух источниках или ИИ-инженер не подтвердил. Каждую закройте явно после своей проверки: до одобрения отметка хранится в этом браузере, при одобрении сервер сохранит, кто и когда закрыл строку.
          </p>
        )}
        {d.rows.length === 0 ? <div className={`${td} text-muted`}>Строк нет</div> : <FactsTable rows={d.rows} m={{ closed, missing, canClose, onToggle: toggle }} />}
      </Card>

      <TextBlock md={d.body_md} />
      <SourcesStats d={d} />
    </>
  );
}
