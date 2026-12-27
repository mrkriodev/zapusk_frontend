import { useState } from "react";
import { Check, FileWarning, Pencil, RotateCw, ScanLine, Undo2 } from "lucide-react";
import { getLang, t } from "../../i18n/i18n";
import type { ConfirmValuesRequest, PartPassport, PassportItem } from "../../types/apiTypes/UserFilesTypes";
import { refText } from "../refText";
import { dimLabel } from "../dimText";
import { extractedText, shownValue } from "./passportFlag";
import { passportNumber, passportUnit, unitForServer } from "./passportUnits";
import { sheetsHintView } from "./sheetsHint";
import { METHOD_TEXT, STATUS_TEXT, STATUS_TONE, parseValue } from "./passportItems";

// Части «Технического паспорта», общие с режимом «Лист» Студии (С1): строка значения, правка, ТТ, подсказка без листа

export function Legend({ tone, text }: { tone: string; text: string }) {
  return <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="inline-block h-2.5 w-3.5 rounded-sm border" style={{ borderColor: tone, background: `color-mix(in srgb, ${tone} 18%, transparent)` }} />{text}</span>;
}

export type RowProps = {
  item: PassportItem; canEdit: boolean; busy: boolean; selected: boolean; editing: boolean;
  onSelect: () => void; onEdit: () => void; onCancel: () => void; onSend: (v: ConfirmValuesRequest["values"][number]) => Promise<void>;
};

export function Row({ item, canEdit, busy, selected, editing, onSelect, onEdit, onCancel, onSend }: RowProps) {
  const where = refText(item.source);
  const label = item.label ? t(item.label) : t(dimLabel({ prefix: item.prefix, unit: item.unit }));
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
              {t("было: {v}", { v: extractedText(item) })}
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
export function EditForm({ item, busy, onCancel, onSend }: Pick<RowProps, "item" | "busy" | "onCancel" | "onSend">) {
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

export function TechRequirements({ data }: { data: PartPassport }) {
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

export function SheetsHintBox({ hint, reason, onReread }: { hint: PartPassport["sheets_hint"]; reason: PartPassport["sheets_reason"]; onReread?: () => void }) {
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
