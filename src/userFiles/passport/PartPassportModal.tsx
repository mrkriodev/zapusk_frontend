import { useMemo, useRef, useState } from "react";
import { CheckCheck, Loader2, X } from "lucide-react";
import { useConfirmUserFileValuesMutation, useGetUserFilePassportQuery } from "../../api/repository/UserFilesApi";
import { useDialogFocus } from "../../components/useDialogFocus";
import { t } from "../../i18n/i18n";
import type { ConfirmValuesRequest, UserFile } from "../../types/apiTypes/UserFilesTypes";
import { GROUP_LABEL, GROUP_ORDER, SURE } from "./passportFlag";
import SheetView from "./SheetView";
import { Legend, Row, SheetsHintBox, TechRequirements } from "./passportParts";
import { apiError, visible, type Filter } from "./passportItems";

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

  const dialog = useRef<HTMLElement>(null);
  // Фокус внутри окна, Tab по кругу; Escape сначала закрывает правку значения, потом окно; фокус возвращается на кнопку
  useDialogFocus(dialog, () => (editing ? setEditing(null) : onClose()));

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
      <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="passport-title"
        className="relative flex outline-none h-full w-full max-w-7xl flex-col overflow-hidden bg-card shadow-[0_24px_64px_rgb(0_0_0/0.22)] sm:rounded-3xl">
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
            {/* Строка «лист показан не полностью» над листом: на узком экране блок растёт по содержимому,
                а область листа — не ниже, чем без строки (42vh за вычетом полей и легенды) */}
            <div className={`flex shrink-0 flex-col gap-2 p-3 sm:p-4 lg:h-auto lg:min-w-0 lg:flex-1 ${sheet?.partial ? "h-auto" : "h-[42vh]"}`}>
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
                <SheetView key={sheet.n} fileId={file.id} sheet={sheet} items={items} selected={selected} onSelect={(id) => select(id, true)}
                  partialMinH="max-lg:min-h-[calc(42vh-4.25rem)]" />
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

