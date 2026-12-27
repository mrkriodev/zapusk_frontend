import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getLang, t } from "../i18n/i18n";
import type { DocTable, EngineeringDocument } from "../types/apiTypes/UserFilesTypes";
import { dimNumber } from "./dimText";
import { passportUnit } from "./passport/passportUnits";

// «Ещё в файле: таблиц: 1, фрагментов текста: 3» — раскрываемый просмотр таблиц, формул и текста из ответа /document.
// Только показ: в Лабораторию отсюда ничего не переносится.

const ROWS = 100;
// Подписи, которые пишет в таблицы сам читатель файла (user_files_readers: kompas FRW_KIND/FRW_CHECK, dxf _DIM_KIND)
const READER_LABELS = new Set([
  "линейный", "диаметр", "радиус", "угловой", "сферический диаметр", "сферический радиус", "резьба", "длина дуги",
  "совпадает с геометрией", "совпадает с округлением до 0,1 мм", "не совпадает с геометрией", "текст вписан вручную", "геометрия не найдена",
  "Листы", // dxf «Сведения о файле»
]);
// Столбцы размеров (kompas DIM_HEADER/FRW_DIM_HEADER, dxf и PMI «Размеры»): только в них числа с разрядами,
// в остальных таблицах (xlsx, csv, слои и блоки DXF) число — как в файле: артикул 1234567 не станет «1 234 567»
const DIM_COLS = new Set(["Номинал", "Верх. откл.", "Ниж. откл.", "По геометрии", "номинал", "верхнее", "нижнее"]);
const CHUNKS = 20;

function cell(v: DocTable["rows"][number][number], lang: ReturnType<typeof getLang>, unitCol: boolean, dimCol: boolean): string {
  if (v == null || v === "") return "—";
  // столбец «Ед.»: mm/deg читателя → «мм»/«°» на языке сайта
  if (unitCol && typeof v === "string") return passportUnit(v, lang) || v;
  if (typeof v === "number") return dimNumber(v, lang, dimCol);
  if (typeof v === "boolean") return v ? t("да") : t("нет");
  // подписи читателя («линейный», «совпадает с геометрией») — на языке сайта; текст файла — как есть,
  // даже если совпал с ключом словаря сайта
  const text = String(v);
  return READER_LABELS.has(text) ? t(text) : text;
}

export function TableView({ table, limit, total = table.rows.length }: { table: DocTable; limit?: number; total?: number }) {
  const lang = getLang();
  const rows = table.rows.slice(0, limit ?? ROWS);
  const unitCol = table.header.indexOf("Ед.");
  return (
    <figure className="mt-2" data-doc-table={table.title ?? ""}>
      {table.title && <figcaption className="text-xs font-medium text-ink-2">{t(table.title)} · {t("строк: {n}", { n: total })}</figcaption>}
      <div className="mt-1 max-h-80 overflow-auto rounded-lg ring-1 ring-line" tabIndex={0} role="region" aria-label={table.title ? t(table.title) : t("Таблица")}>
        <table className="min-w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-panel-2 text-ink-2">
            <tr>
              {table.header.map((h, i) => {
                const unit = passportUnit(table.units?.[i], lang);
                return <th key={i} scope="col" className="whitespace-nowrap px-2 py-1 font-medium">{t(h)}{unit ? `, ${unit}` : ""}</th>;
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-t border-line/70 text-ink">
                {row.map((v, c) => <td key={c} className="px-2 py-1 align-top whitespace-nowrap">{cell(v, lang, c === unitCol, DIM_COLS.has(table.header[c]))}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit != null && total > rows.length && <p data-rows-more className="mt-1 text-xs text-muted">{t("Ещё строк: {n}", { n: total - rows.length })}</p>}
      {limit == null && table.rows.length > ROWS && <p className="mt-1 text-xs text-muted">{t("Показаны первые {n} строк из {total}", { n: ROWS, total: table.rows.length })}</p>}
    </figure>
  );
}

export function DocExtras({ doc }: { doc: Pick<EngineeringDocument, "tables" | "formulas" | "text_chunks"> }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const extras = [
    doc.tables.length ? t("таблиц: {n}", { n: doc.tables.length }) : null,
    doc.formulas.length ? t("формул: {n}", { n: doc.formulas.length }) : null,
    doc.text_chunks.length ? t("фрагментов текста: {n}", { n: doc.text_chunks.length }) : null,
  ].filter(Boolean);
  if (extras.length === 0) return null;
  return (
    <div className="mt-2" data-doc-extras>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)} data-extras-toggle
        className="inline-flex items-center gap-1 rounded text-left text-xs text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        <span>{t("Ещё в файле: {list}", { list: extras.join(", ") })}</span>
      </button>
      {open && (
        <div id={panelId} className="mt-1 space-y-3" data-extras-panel>
          {doc.tables.map((table, i) => <TableView key={i} table={table} />)}
          {doc.formulas.length > 0 && (
            <section data-doc-formulas>
              <h4 className="text-xs font-medium text-ink-2">{t("Формулы")}</h4>
              <ul className="mt-1 space-y-1">
                {doc.formulas.slice(0, CHUNKS).map((f, i) => <li key={i}><code className="text-xs [overflow-wrap:anywhere]">{f.latex}</code></li>)}
              </ul>
            </section>
          )}
          {doc.text_chunks.length > 0 && (
            <section data-doc-texts>
              <h4 className="text-xs font-medium text-ink-2">{t("Текст файла")}</h4>
              <ul className="mt-1 space-y-1.5">
                {doc.text_chunks.slice(0, CHUNKS).map((c, i) => (
                  <li key={i} data-doc-text className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-panel-2 px-2 py-1.5 text-xs text-ink [overflow-wrap:anywhere]">{c.text}</li>
                ))}
              </ul>
              {doc.text_chunks.length > CHUNKS && <p className="mt-1 text-xs text-muted">{t("Показаны первые {n} фрагментов из {total}", { n: CHUNKS, total: doc.text_chunks.length })}</p>}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
