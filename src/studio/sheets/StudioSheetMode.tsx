import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, Info, Loader2, Lock, Pencil, ScanLine, Undo2, X } from "lucide-react";
import { useConfirmUserFileValuesMutation, useGetUserFileDocumentQuery, useGetUserFilePassportQuery } from "../../api/repository/UserFilesApi";
import { getLang, t } from "../../i18n/i18n";
import type { ConfirmValuesRequest, PartPassport, PassportItem, UserFile } from "../../types/apiTypes/UserFilesTypes";
import { trapTab } from "../../userFiles/focusTrap";
import { refText } from "../../userFiles/refText";
import { dimLabel } from "../../userFiles/dimText";
import { GROUP_ORDER, shownValue } from "../../userFiles/passport/passportFlag";
import { passportNumber } from "../../userFiles/passport/passportUnits";
import { EditForm, Legend, SheetsHintBox } from "../../userFiles/passport/passportParts";
import { METHOD_TEXT, STATUS_TEXT, STATUS_TONE, apiError } from "../../userFiles/passport/passportItems";
import SheetView from "../../userFiles/passport/SheetView";
import { KompasThumbnail, SpecTable } from "./KompasViews";
import PdfPairBar from "./PdfPair";
import { KOMPAS_EXTS, fileExt, framed } from "./studioSheetsFlag";
import { sheetWriteRefused, useSheetWrite } from "./sheetWrite";
import { useAuth } from "../../auth/authStore";

type Props = { file: UserFile; canEdit: boolean; onClose: () => void; onReread?: () => void; switcher: ReactNode };
type Send = (v: ConfirmValuesRequest["values"][number]) => Promise<void>;

/** Ввод текста — горячие клавиши J/K не перехватываем */
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Студия, режим «Лист» (С1): лист чертежа с рамками значений (тот же SheetView, что у «Технического паспорта»),
 * карточка выбранного значения (номинал, допуск, посадка, источник, уверенность) с «Подтвердить» и «Исправить»
 * через POST /user-files/{id}/values, фильтр «только неподтверждённые», значения без рамки — отдельным списком.
 * КОМПАС: у .cdw/.frw листа нет — миниатюра из файла, у .spw — таблица спецификации из GET /document.
 * Запись (подтвердить, исправить, снять) — только на платных тарифах (sheetWrite.ts): на FREE и у гостя вместо кнопок
 * строка «Подтверждать и исправлять значения можно на платных тарифах», пока тариф не известен — ни кнопок, ни строки.
 * Пара «.cdw + PDF» (флаг сервера): лист и рамки из PDF, значения из .cdw, подпись «Лист из PDF», выбор и разрыв пары.
 * Клавиатура: J/K или ↓/↑ в списке — следующее и предыдущее значение, на листе — + − 0 и стрелки, Esc — закрыть.
 */
export default function StudioSheetMode({ file, canEdit, onClose, onReread, switcher }: Props) {
  const ext = fileExt(file);
  const kompas = KOMPAS_EXTS.has(ext);
  const passport = useGetUserFilePassportQuery(file.id);
  const doc = useGetUserFileDocumentQuery(file.id, { skip: ext !== ".spw" });
  const [confirm, confirmState] = useConfirmUserFileValuesMutation();
  const { write: plan, refresh: refreshPlan } = useSheetWrite();
  // Сервер отказал по тарифу (403 sheet_write) — дальше как на FREE, даже если /users/me ещё считает тариф платным
  const [refused, setRefused] = useState(false);
  const write = refused ? "free" : plan;
  const canWrite = canEdit && write === "paid";
  const [selected, setSelected] = useState<string | null>(null);
  const [sheetN, setSheetN] = useState<number | null>(null);
  const [onlyTodo, setOnlyTodo] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // После отказа кнопки записи, с которых открылось окно тарифа, исчезают: когда окно закроется, фокус — обратно в «Лист»
  const { gate } = useAuth();
  useEffect(() => {
    const root = dialog.current;
    if (refused && !gate && root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
  }, [refused, gate]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => { document.body.style.overflow = prev; opener?.focus?.(); };
  }, []);

  const data = passport.data;
  const sheetNs = useMemo(() => data?.sheets.map((s) => s.n) ?? [], [data]);
  const items = useMemo(() => (data ? GROUP_ORDER.flatMap((g) => data.groups[g] ?? []) : []), [data]);
  const shown = items.filter((i) => !onlyTodo || i.status === "extracted" || i.value_id === selected);
  // Значений нет (так бывает у .spw): без счётчика, фильтра и списка — листу или таблице вся площадь
  const empty = Boolean(data && data.counts.total === 0);
  const onSheet = shown.filter((i) => framed(i, sheetNs));
  const offSheet = shown.filter((i) => !framed(i, sheetNs));
  // Порядок J/K — как в списке: сначала значения на листе, потом без рамки
  const order = [...onSheet, ...offSheet];
  const sheet = data?.sheets.find((s) => s.n === sheetN) ?? data?.sheets[0] ?? null;
  const current = items.find((i) => i.value_id === selected) ?? null;
  const fromPdf = data?.sheets_from === "pdf";

  const select = (valueId: string, focusRow = false) => {
    setSelected(valueId);
    setEditing(false);
    const item = items.find((i) => i.value_id === valueId);
    if (item && framed(item, sheetNs) && item.source.sheet_n !== sheet?.n) setSheetN(item.source.sheet_n ?? null);
    window.setTimeout(() => {
      const row = list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(valueId)}"]`);
      row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      if (focusRow) row?.focus();
    }, 0);
  };

  const step = (delta: number, focusRow: boolean) => {
    if (!order.length) return;
    const at = order.findIndex((i) => i.value_id === selected);
    const next = at < 0 ? (delta > 0 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
    select(order[next].value_id, focusRow);
  };

  const onKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (editing) setEditing(false);
      else onClose();
      return;
    }
    if (event.key === "Tab") return trapTab(event, dialog.current);
    if (typing(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    const k = event.key.toLowerCase();
    if (k === "j" || k === "k" || k === "о" || k === "л") {
      event.preventDefault();
      step(k === "j" || k === "о" ? 1 : -1, list.current?.contains(document.activeElement) ?? false);
    }
  };

  const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (typing(event.target)) return;
    event.preventDefault();
    step(event.key === "ArrowDown" ? 1 : -1, true);
  };

  const send: Send = async (values) => {
    if (!canWrite) return;
    setError(null);
    try {
      await confirm({ id: file.id, values: [values], surface: "studio_sheet" }).unwrap();
      setEditing(false);
    } catch (e) {
      if (sheetWriteRefused(e)) {
        // Одно сообщение: общее окно тарифа (baseApi → showGate, FEATURE_TEXT.sheet_write); строки под карточкой нет
        setRefused(true);
        setEditing(false);
        refreshPlan();
        return;
      }
      const detail = (e as { data?: { detail?: { message?: string } } }).data?.detail;
      setError(detail?.message || t("Не удалось сохранить, попробуйте ещё раз"));
    }
  };

  const title = [data?.part.designation, data?.part.name].filter(Boolean).join(" · ") || file.name;

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center sm:p-4" data-studio-sheets>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="studio-sheets-title" tabIndex={-1} onKeyDown={onKey}
        className="relative flex h-full w-full max-w-[1600px] flex-col overflow-hidden bg-card shadow-[0_24px_64px_rgb(0_0_0/0.22)] outline-none sm:rounded-3xl">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{t("Студия · лист чертежа")}</p>
            <h2 id="studio-sheets-title" className="text-base font-medium tracking-tight text-ink [overflow-wrap:anywhere] sm:text-lg" data-studio-part>{title}</h2>
          </div>
          {switcher}
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} data-studio-close
            className="-m-1 rounded-full p-2 text-muted hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        {passport.isLoading ? (
          <p role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t("Открываем лист…")}</p>
        ) : passport.isError || !data ? (
          <p role="alert" data-studio-error className="flex flex-1 items-center justify-center p-6 text-center text-sm text-danger">{apiError(passport.error)}</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className={`flex flex-col gap-2 p-3 sm:p-4 lg:min-w-0 lg:flex-1 ${empty ? "min-h-0 flex-1" : "h-[46vh] shrink-0 lg:h-auto"}`}>
              {ext === ".cdw" && <PdfPairBar fileId={file.id} data={data} canEdit={canEdit} />}
              {data.sheets.length > 1 && (
                <div role="tablist" aria-label={t("Листы")} className="flex flex-wrap gap-1">
                  {data.sheets.map((s) => (
                    <button key={s.n} type="button" role="tab" aria-selected={s.n === sheet?.n} data-sheet-tab={s.n} onClick={() => setSheetN(s.n)}
                      className={`rounded-full px-3 py-1 text-xs font-medium ring-1 focus-visible:outline-2 focus-visible:outline-accent ${s.n === sheet?.n ? "bg-accent-soft text-accent-text ring-accent/40" : "text-ink-2 ring-line hover:bg-panel-3"}`}>
                      {s.layout && s.layout !== "Model" ? s.layout : s.page ? t("Страница {n}", { n: s.page }) : t("Лист {n}", { n: s.n })}
                    </button>
                  ))}
                </div>
              )}
              {sheet ? (
                <SheetView key={`${data.pdf_file_id ?? file.id}:${sheet.n}`} fileId={file.id} sheet={sheet} items={shown} selected={selected} onSelect={(id) => select(id)} />
              ) : ext === ".spw" ? (
                <SpecTable doc={doc.data} loading={doc.isLoading} failed={doc.isError} />
              ) : kompas ? (
                <KompasThumbnail fileId={file.id} has={Boolean(data.has_thumbnail)} />
              ) : (
                <SheetsHintBox hint={data.sheets_hint} reason={data.sheets_reason} onReread={onReread ? () => { onClose(); onReread(); } : undefined} />
              )}
              {empty && ext !== ".spw" && <p className="text-sm text-muted" data-studio-empty>{t("В файле не нашлось значений для паспорта")}</p>}
              <ReadNote data={data} kompas={kompas} />
              {sheet && !empty && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted" data-sheet-legend>
                  <Legend tone="var(--color-warning)" text={t("ждёт проверки")} />
                  <Legend tone="var(--color-success)" text={t("подтверждено")} />
                  <Legend tone="var(--color-accent)" text={t("исправлено")} />
                  <span className="max-sm:hidden">{t("Лист: колесо, + − 0 и стрелки. Значения: J и K")}</span>
                </p>
              )}
            </div>

            {!empty && <div className="flex min-h-0 flex-1 flex-col border-t border-line lg:w-[380px] lg:flex-none lg:border-l lg:border-t-0 xl:w-[440px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
                <p className="mr-auto text-sm text-ink" data-studio-counts>
                  {t("Подтверждено {done} из {total}", { done: data.counts.confirmed + data.counts.corrected, total: data.counts.total })}
                </p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-2">
                  <input type="checkbox" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} data-only-todo
                    className="h-4 w-4 accent-[var(--color-accent)]" />
                  {t("Только неподтверждённые")}
                </label>
              </div>
              <ValueCard item={current} canEdit={canWrite} planNote={canEdit && write === "free"} busy={confirmState.isLoading} editing={editing}
                onEdit={() => setEditing(true)} onCancel={() => setEditing(false)} onSend={send} />
              {error && <p role="alert" data-studio-save-error className="px-4 pt-2 text-sm text-danger">{error}</p>}
              <div ref={list} onKeyDown={onListKey} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6" data-studio-list>
                {onlyTodo && !shown.length && <p className="mt-4 text-sm text-muted" data-all-done>{t("Все значения проверены")}</p>}
                {sheet && <ValueList id="on-sheet" title={t("На листе")} items={onSheet} selected={selected} onSelect={select} />}
                <ValueList id="off-sheet" title={sheet ? t("Без рамки на листе") : t("Значения из файла")} items={offSheet} selected={selected} onSelect={select}
                  note={sheet && offSheet.length ? (fromPdf ? t("В PDF значение не найдено однозначно — оно взято из .cdw, сверьте с листом") : t("Место на листе не найдено — сверьте по ссылке на файл")) : undefined} />
              </div>
            </div>}
          </div>
        )}
      </section>
    </div>
  );
}

/** Неполное чтение: «прочитано N, не разобрано M» (поле read), иначе по статусу partial; у КОМПАС — всегда «сверьте» */
function ReadNote({ data, kompas }: { data: PartPassport; kompas: boolean }) {
  const read = data.read;
  const partial = read && read.unparsed > 0
    ? t("Прочитано {n}, не разобрано {m}", { n: read.parsed, m: read.unparsed })
    : data.status === "partial" ? t("Прочитано не полностью") : null;
  if (!partial && !kompas) return null;
  return (
    <div className="space-y-1 text-xs">
      {partial && (
        <p data-read-note={read && read.unparsed > 0 ? "counts" : "partial"} className="flex items-start gap-1.5 rounded-xl bg-warning-soft px-3 py-1.5 text-ink ring-1 ring-warning/40">
          <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{partial}. {t("Неразобранное не показано — сверьте с чертежом")}</span>
        </p>
      )}
      {kompas && (
        <p data-kompas-note className="flex items-start gap-1.5 text-muted">
          <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{t("Файл КОМПАС читается без КОМПАС — часть значений может не попасть в список. Сверьте с чертежом")}</span>
        </p>
      )}
    </div>
  );
}

function ValueList({ id, title, items, selected, onSelect, note }: {
  id: string; title: string; items: PassportItem[]; selected: string | null; onSelect: (id: string, focus?: boolean) => void; note?: string;
}) {
  if (!items.length) return null;
  return (
    <section data-value-list={id} className="mt-4" aria-label={title}>
      <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">{title} · {items.length}</h3>
      {note && <p className="mb-1.5 text-[11px] text-muted">{note}</p>}
      <ul className="space-y-1">
        {items.map((item) => {
          const on = item.value_id === selected;
          return (
            <li key={item.value_id}>
              <button type="button" data-row={item.value_id} data-row-status={item.status} aria-current={on || undefined} onClick={() => onSelect(item.value_id)}
                className={`flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left ring-1 focus-visible:outline-2 focus-visible:outline-accent ${on ? "bg-accent-soft/60 ring-accent" : "bg-panel ring-line/70 hover:ring-line-strong"}`}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-muted [overflow-wrap:anywhere]">{itemLabel(item)}</span>
                  <span className="block text-sm font-medium text-ink [overflow-wrap:anywhere]">{shownValue(item)}</span>
                </span>
                {item.pdf_mismatch && <span data-row-mismatch className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-ink ring-1 ring-warning/60">{t("проверьте")}</span>}
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_TONE[item.status]}`}>{t(STATUS_TEXT[item.status])}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const itemLabel = (item: PassportItem) => (item.label ? t(item.label) : t(dimLabel({ prefix: item.prefix, unit: item.unit })));

/** Допуск «+0,1 / −0,2» на языке сайта; нет отклонений — null */
function tolerance(item: PassportItem): string | null {
  const lang = getLang();
  const f = (n: number) => passportNumber(String(Math.abs(n)), lang);
  const parts = [item.tol_plus, item.tol_minus].filter((v): v is number => typeof v === "number");
  if (!parts.length) return null;
  return parts.map((v) => `${v < 0 ? "−" : "+"}${f(v)}`).join(" / ");
}

function ValueCard({ item, canEdit, planNote, busy, editing, onEdit, onCancel, onSend }: {
  item: PassportItem | null; canEdit: boolean; planNote: boolean; busy: boolean; editing: boolean; onEdit: () => void; onCancel: () => void; onSend: Send;
}) {
  if (!item) {
    return <p data-value-card="empty" className="border-b border-line px-4 py-3 text-xs text-muted">{t("Выберите рамку на листе или значение в списке")}</p>;
  }
  const conf = item.confidence != null ? Math.round(item.confidence * 100) : null;
  const tol = tolerance(item);
  const rows: [string, string | null][] = [
    [t("Номинал"), shownValue(item)],
    [t("Допуск"), tol],
    [t("Посадка"), item.fit ?? null],
    [t("Источник"), [t(METHOD_TEXT[item.method] ?? item.method), refText(item.source_cdw ?? item.source)].filter(Boolean).join(" · ")],
    [t("Рамка"), item.source.sheet_source === "pdf" ? [t("лист из PDF"), refText(item.source)].filter(Boolean).join(", ") : null],
    [t("Уверенность"), conf != null ? `${conf} %` : null],
  ];
  return (
    <div data-value-card={item.value_id} data-card-status={item.status} className="border-b border-line bg-panel/60 px-4 py-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted [overflow-wrap:anywhere]">{itemLabel(item)}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_TONE[item.status]}`}>{t(STATUS_TEXT[item.status])}</span>
      </div>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-ink [overflow-wrap:anywhere]" data-card-field={k}>{v}</dd>
          </div>
        ))}
      </dl>
      {item.pdf_mismatch && (
        <p data-card-mismatch className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-warning-soft px-2 py-1 text-xs text-ink ring-1 ring-warning/40">
          <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{t("Проверьте: в PDF записано «{text}». Значение взято из .cdw", { text: item.pdf_mismatch.pdf_text })}</span>
        </p>
      )}
      {!item.source.bbox && <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted"><ScanLine aria-hidden="true" className="h-3 w-3" />{t("Рамки на листе нет")}</p>}
      {planNote && <PlanNote />}
      {editing && canEdit ? (
        <EditForm item={item} busy={busy} onCancel={onCancel} onSend={onSend} />
      ) : canEdit && (
        <div className="mt-2 flex flex-wrap gap-1">
          {item.status === "extracted" && (
            <button type="button" data-card-confirm disabled={busy} onClick={() => void onSend({ value_id: item.value_id })}
              className="inline-flex items-center gap-1 rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success ring-1 ring-success/40 hover:brightness-95 disabled:opacity-60">
              <Check aria-hidden="true" className="h-3.5 w-3.5" />{t("Подтвердить")}
            </button>
          )}
          <button type="button" data-card-edit disabled={busy} onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-ink-2 ring-1 ring-line hover:bg-panel-3 disabled:opacity-60">
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />{t("Исправить")}
          </button>
          {item.status !== "extracted" && (
            <button type="button" data-card-remove disabled={busy} onClick={() => void onSend({ value_id: item.value_id, remove: true })}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-muted ring-1 ring-line hover:bg-panel-3 disabled:opacity-60">
              <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />{t("Снять подтверждение")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}


/** FREE и гость: вместо «Подтвердить» и «Исправить» — что именно доступно на платных тарифах, со ссылкой на тарифы */
function PlanNote() {
  const { token } = useAuth();
  // Порядок слов в переводах разный: ссылка подставляется на место {link}
  const [before, after = ""] = t("Подтверждать и исправлять значения можно на {link}").split("{link}");
  return (
    <p data-card-plan className="mt-2 flex items-start gap-1.5 text-xs text-muted">
      <Lock aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
      <span>
        {before}
        <Link to={token ? "/account/plan" : "/pricing"} className="font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent">
          {t("платных тарифах")}
        </Link>
        {after}
      </span>
    </p>
  );
}
