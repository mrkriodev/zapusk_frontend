import { useEffect, useMemo, useRef, useState } from "react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { Check, CheckCheck, FileWarning, Loader2, Pencil, RotateCw, ScanLine, Undo2, X } from "lucide-react";
import { useConfirmUserFileValuesMutation, useGetUserFilePassportQuery } from "../../api/repository/UserFilesApi";
import { getLang, t } from "../../i18n/i18n";
import type { ConfirmValuesRequest, PartPassport, PassportItem, UserFile } from "../../types/apiTypes/UserFilesTypes";
import { refText } from "../refText";
import { GROUP_LABEL, GROUP_ORDER, SURE, shownValue, valueText } from "./passportFlag";
import { passportNumber, passportUnit, unitForServer } from "./passportUnits";
import SheetView from "./SheetView";
import { sheetsHintView } from "./sheetsHint";

type Filter = "all" | "todo" | "done";

const STATUS_TEXT: Record<PassportItem["status"], string> = { extracted: "ждёт проверки", confirmed: "подтверждено", corrected: "исправлено" };
const STATUS_TONE: Record<PassportItem["status"], string> = {
  extracted: "bg-warning-soft text-ink ring-warning/40",
  confirmed: "bg-success-soft text-success ring-success/40",
  corrected: "bg-accent-soft text-accent-text ring-accent/40",
};
const METHOD_TEXT: Record<string, string> = {
  dxf_entities: "объекты DXF",
  dwg_to_dxf_entities: "объекты DWG через DXF",
  pdf_vector_text: "векторный текст PDF",
  kompas_reader: "чтение КОМПАС",
  step_pmi: "аннотации STEP",
  model_geometry: "геометрия модели",
};

function apiError(error: unknown): string {
  const e = error as FetchBaseQueryError & { data?: { detail?: { code?: string; message?: string } } };
  if (e?.status === 404 && e.data?.detail?.code === "feature_disabled") return t("Технический паспорт на сервере пока не включён");
  if (e?.status === 409) return t("Файл ещё читается — откройте паспорт, когда чтение закончится");
  return e?.data?.detail?.message || t("Не удалось загрузить паспорт");
}

/** Число из поля «Исправить»: запятая как десятичный разделитель; не число — оставляем строкой */
function parseValue(raw: string, before: PassportItem["value"]): PassportItem["value"] {
  const text = raw.trim();
  if (typeof before === "number" || typeof before === "string" && /^[-+]?\d/.test(before)) {
    const n = Number(text.replace(",", ".").replace(/\s/g, ""));
    if (text && Number.isFinite(n)) return n;
  }
  return text;
}

/** onReread — перечитывание со страницы (с окном про подтверждённые значения); нет — кнопку не показываем */
type Props = { file: UserFile; canEdit: boolean; onClose: () => void; onReread?: () => void };

/**
 * Технический паспорт детали (D2, T95): лист чертежа с рамками извлечённых значений и список паспорта
 * (обозначение, материал, масса, габариты, размеры с допусками, шероховатость, ТТ). Клик по рамке выбирает строку,
 * клик по строке — рамку. Подтверждение и исправление — тот же POST /user-files/{id}/values, что у «Как я понял».
 */
export default function PartPassportModal({ file, canEdit, onClose, onReread }: Props) {
  const passport = useGetUserFilePassportQuery(file.id);
  const [confirm, confirmState] = useConfirmUserFileValuesMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const [sheetN, setSheetN] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (editing) setEditing(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, onClose]);

  const data = passport.data;
  const items = useMemo(() => (data ? GROUP_ORDER.flatMap((g) => data.groups[g] ?? []) : []), [data]);
  const sheet = data?.sheets.find((s) => s.n === sheetN) ?? data?.sheets[0] ?? null;
  const sure = items.filter((i) => i.status === "extracted" && (i.confidence ?? 0) >= SURE);

  const select = (valueId: string, fromSheet: boolean) => {
    setSelected(valueId);
    const item = items.find((i) => i.value_id === valueId);
    if (item?.source.sheet_n && item.source.sheet_n !== sheet?.n) setSheetN(item.source.sheet_n);
    if (fromSheet) {
      if (filter !== "all" && !visible(item, filter)) setFilter("all");
      window.setTimeout(() => list.current?.querySelector(`[data-item="${CSS.escape(valueId)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
    }
  };

  const send = async (values: ConfirmValuesRequest["values"]) => {
    setError(null);
    try {
      await confirm({ id: file.id, values }).unwrap();
      return true;
    } catch (e) {
      const detail = (e as { data?: { detail?: { message?: string } } }).data?.detail;
      setError(detail?.message || t("Не удалось сохранить, попробуйте ещё раз"));
      return false;
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center sm:p-4" data-passport-modal>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-labelledby="passport-title"
        className="relative flex h-full w-full max-w-7xl flex-col overflow-hidden bg-card shadow-[0_24px_64px_rgb(0_0_0/0.22)] sm:rounded-3xl">
        <header className="flex items-start gap-3 border-b border-line px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 id="passport-title" className="text-lg font-medium tracking-tight text-ink">{t("Технический паспорт детали")}</h2>
            <p className="text-sm text-ink-2 [overflow-wrap:anywhere]" data-passport-part>
              {[data?.part.designation, data?.part.name].filter(Boolean).join(" · ") || file.name}
            </p>
            {data && (
              <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]" data-passport-version>
                {t("Версия: файл {name}, {sha}", { name: file.name, sha: data.version.sha256.slice(0, 8) })}
                {data.version.read_at ? ` · ${t("прочитан {date}", { date: new Date(data.version.read_at).toLocaleString() })}` : ""}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} data-passport-close
            className="-m-1 rounded-full p-2 text-muted hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        {passport.isLoading ? (
          <p role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t("Собираем паспорт…")}</p>
        ) : passport.isError || !data ? (
          <p role="alert" data-passport-error className="flex flex-1 items-center justify-center p-6 text-center text-sm text-danger">{apiError(passport.error)}</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex h-[42vh] shrink-0 flex-col gap-2 p-3 sm:p-4 lg:h-auto lg:min-w-0 lg:flex-1">
              {data.sheets.length > 1 && (
                <div role="tablist" aria-label={t("Листы")} className="flex flex-wrap gap-1">
                  {data.sheets.map((s) => (
                    <button key={s.n} type="button" role="tab" aria-selected={s.n === sheet?.n} data-sheet-tab={s.n} onClick={() => setSheetN(s.n)}
                      className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${s.n === sheet?.n ? "bg-accent-soft text-accent-text ring-accent/40" : "text-ink-2 ring-line hover:bg-panel-3"}`}>
                      {s.layout && s.layout !== "Model" ? s.layout : s.page ? t("Страница {n}", { n: s.page }) : t("Лист {n}", { n: s.n })}
                    </button>
                  ))}
                </div>
              )}
              {sheet ? (
                <SheetView key={sheet.n} fileId={file.id} sheet={sheet} items={items} selected={selected} onSelect={(id) => select(id, true)} />
              ) : (
                <SheetsHintBox hint={data.sheets_hint} reason={data.sheets_reason}
                  onReread={onReread ? () => { onClose(); onReread(); } : undefined} />
              )}
              {sheet && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted" data-sheet-legend>
                  <Legend tone="var(--color-warning)" text={t("ждёт проверки")} />
                  <Legend tone="var(--color-success)" text={t("подтверждено")} />
                  <Legend tone="var(--color-accent)" text={t("исправлено")} />
                  <span>{t("Масштаб — колесо или кнопки, сдвиг — перетаскивание")}</span>
                </p>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col border-t border-line lg:w-[440px] lg:flex-none lg:border-l lg:border-t-0">
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
                <p className="mr-auto text-sm text-ink" data-passport-counts>
                  {t("Подтверждено {done} из {total}", { done: data.counts.confirmed + data.counts.corrected, total: data.counts.total })}
                </p>
                <div role="radiogroup" aria-label={t("Показать")} className="flex rounded-full bg-panel-2 p-0.5 text-xs">
                  {(["all", "todo", "done"] as Filter[]).map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={filter === f} data-filter={f} onClick={() => setFilter(f)}
                      className={`rounded-full px-2.5 py-1 font-medium ${filter === f ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                      {f === "all" ? t("Все") : f === "todo" ? t("Ждут проверки") : t("Проверено")}
                    </button>
                  ))}
                </div>
              </div>
              {canEdit && sure.length > 0 && (
                <div className="border-b border-line px-4 py-2">
                  <button type="button" data-confirm-sure disabled={confirmState.isLoading}
                    onClick={() => void send(sure.map((i) => ({ value_id: i.value_id })))}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover disabled:opacity-60">
                    <CheckCheck aria-hidden="true" className="h-4 w-4" />
                    {t("Подтвердить уверенные (≥ 0,9): {n}", { n: sure.length })}
                  </button>
                </div>
              )}
              {error && <p role="alert" data-passport-save-error className="px-4 pt-2 text-sm text-danger">{error}</p>}
              <div ref={list} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6" data-passport-list>
                {data.counts.total === 0 && <p className="mt-4 text-sm text-muted">{t("В файле не нашлось значений для паспорта")}</p>}
                {GROUP_ORDER.map((g) => {
                  const rows = (data.groups[g] ?? []).filter((i) => visible(i, filter));
                  if (!rows.length) return null;
                  return (
                    <section key={g} data-group={g} className="mt-4">
                      <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t(GROUP_LABEL[g])} · {rows.length}</h3>
                      <ul className="space-y-1.5">
                        {rows.map((item) => (
                          <Row key={item.value_id} item={item} canEdit={canEdit} busy={confirmState.isLoading}
                            selected={item.value_id === selected} editing={editing === item.value_id}
                            onSelect={() => select(item.value_id, false)} onEdit={() => { setEditing(item.value_id); setSelected(item.value_id); }}
                            onCancel={() => setEditing(null)}
                            onSend={async (v) => { if (await send([v])) setEditing(null); }} />
                        ))}
                      </ul>
                    </section>
                  );
                })}
                {filter !== "done" && <TechRequirements data={data} />}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function visible(item: PassportItem | undefined, filter: Filter) {
  if (!item) return false;
  return filter === "all" || (filter === "todo" ? item.status === "extracted" : item.status !== "extracted");
}

function Legend({ tone, text }: { tone: string; text: string }) {
  return <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="inline-block h-2.5 w-3.5 rounded-sm border" style={{ borderColor: tone, background: `color-mix(in srgb, ${tone} 18%, transparent)` }} />{text}</span>;
}

type RowProps = {
  item: PassportItem; canEdit: boolean; busy: boolean; selected: boolean; editing: boolean;
  onSelect: () => void; onEdit: () => void; onCancel: () => void; onSend: (v: ConfirmValuesRequest["values"][number]) => Promise<void>;
};

function Row({ item, canEdit, busy, selected, editing, onSelect, onEdit, onCancel, onSend }: RowProps) {
  const where = refText(item.source);
  const label = item.label ? t(item.label) : item.prefix === "⌀" ? t("Диаметр") : item.prefix?.startsWith("R") || item.prefix === "SR" ? t("Радиус") : t("Размер");
  const conf = item.confidence != null ? Math.round(item.confidence * 100) : null;
  return (
    <li data-item={item.value_id} data-item-status={item.status} data-selected={selected || undefined}
      className={`rounded-xl px-3 py-2 ring-1 transition-colors ${selected ? "bg-accent-soft/60 ring-accent" : "bg-panel ring-line/70 hover:ring-line-strong"}`}>
      <button type="button" onClick={onSelect} className="flex w-full items-start gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent">
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted [overflow-wrap:anywhere]">{label}</span>
          <span className="block text-[15px] font-medium text-ink [overflow-wrap:anywhere]" data-item-value>{shownValue(item)}</span>
          {item.status === "corrected" && (
            <span className="block text-[11px] text-muted" data-item-was>
              {t("было: {v}", { v: valueText(item.extracted.value, item.extracted.unit) })}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_TONE[item.status]}`}>{t(STATUS_TEXT[item.status])}</span>
          {item.source.bbox && <span className="inline-flex items-center gap-0.5 text-[11px] text-muted"><ScanLine aria-hidden="true" className="h-3 w-3" />{t("на листе")}</span>}
        </span>
      </button>
      <p className="mt-1 text-[11px] text-muted [overflow-wrap:anywhere]">
        {[conf != null && item.status === "extracted" ? t("уверенность {n} %", { n: conf }) : null, t(METHOD_TEXT[item.method] ?? item.method), where].filter(Boolean).join(" · ")}
      </p>
      {editing ? (
        <EditForm item={item} busy={busy} onCancel={onCancel} onSend={onSend} />
      ) : canEdit && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {item.status === "extracted" && (
            <button type="button" data-item-confirm disabled={busy} onClick={() => void onSend({ value_id: item.value_id })}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-success ring-1 ring-success/40 hover:bg-success-soft disabled:opacity-60">
              <Check aria-hidden="true" className="h-3.5 w-3.5" />{t("Подтвердить")}
            </button>
          )}
          <button type="button" data-item-edit disabled={busy} onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line hover:bg-panel-3 disabled:opacity-60">
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />{t("Исправить")}
          </button>
          {item.status !== "extracted" && (
            <button type="button" data-item-remove disabled={busy} onClick={() => void onSend({ value_id: item.value_id, remove: true })}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted ring-1 ring-line hover:bg-panel-3 disabled:opacity-60">
              <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />{t("Снять подтверждение")}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** «Исправить»: монтируется при открытии, поэтому начальные значения — из useState, без эффекта */
function EditForm({ item, busy, onCancel, onSend }: Pick<RowProps, "item" | "busy" | "onCancel" | "onSend">) {
  const lang = getLang();
  const [value, setValue] = useState(item.value == null ? "" : typeof item.value === "number" ? passportNumber(String(item.value), lang) : String(item.value));
  // Единица — на языке сайта; на сервер уходит код читателя, если пользователь её не менял (unitForServer)
  const [unit, setUnit] = useState(passportUnit(item.unit, lang));
  return (
    <form className="mt-2 flex flex-wrap items-end gap-2" data-edit-form
      onSubmit={(event) => { event.preventDefault(); void onSend({ value_id: item.value_id, value: parseValue(value, item.extracted.value), unit: unitForServer(unit, item.unit, lang) }); }}>
      <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[11px] text-muted">{t("Значение")}
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} data-edit-value
          className="rounded-lg bg-card px-2 py-1.5 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent" />
      </label>
      <label className="flex w-20 flex-col gap-0.5 text-[11px] text-muted">{t("Единица")}
        <input value={unit} onChange={(e) => setUnit(e.target.value)} data-edit-unit
          className="rounded-lg bg-card px-2 py-1.5 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent" />
      </label>
      <button type="submit" disabled={busy || !value.trim()} data-edit-save className="rounded-full bg-accent-strong px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60">{t("Сохранить")}</button>
      <button type="button" onClick={onCancel} className="rounded-full bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink hover:bg-panel-3">{t("Отмена")}</button>
    </form>
  );
}

function TechRequirements({ data }: { data: PartPassport }) {
  if (!data.tech_requirements.length) return null;
  return (
    <section data-group="tech_requirements" className="mt-4">
      <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("Технические требования")}</h3>
      {data.tech_requirements.map((tt, i) => (
        <p key={i} className="whitespace-pre-line rounded-xl bg-panel px-3 py-2 text-sm text-ink ring-1 ring-line/70">{tt.text}</p>
      ))}
      <p className="mt-1 text-[11px] text-muted">{t("Текст ТТ — как в файле, без подтверждения")}</p>
    </section>
  );
}

function SheetsHintBox({ hint, reason, onReread }: { hint: PartPassport["sheets_hint"]; reason: PartPassport["sheets_reason"]; onReread?: () => void }) {
  const view = sheetsHintView(hint, reason);
  return (
    <div data-sheets-hint={view.hint} data-sheets-reason={reason ?? "none"}
      className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl bg-panel px-6 text-center ring-1 ring-line/70">
      <FileWarning aria-hidden="true" className="h-7 w-7 text-muted" strokeWidth={1.6} />
      <p className="text-sm font-medium text-ink">{t(view.title)}</p>
      <p className="max-w-sm text-xs text-muted">{t(view.body)}</p>
      {view.reread && onReread && (
        <button type="button" data-sheets-reread onClick={onReread}
          className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
          <RotateCw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t("Перечитать файл")}
        </button>
      )}
    </div>
  );
}
