import { t } from "../i18n/i18n";
import type { EngineeringDocument } from "../types/apiTypes/UserFilesTypes";
import { TableView } from "./DocExtras";
import { formatNumber } from "./texts";
import { refText } from "./refText";

/** Сколько строк таблицы показываем в карточке, остальное — «ещё N» */
const ROWS = 20;

/** Расчётный файл (Abaqus, Nastran, VTU): сводка и таблицы. Только показ — в расчёт отсюда ничего не переносится. */
export function CaeModelCard({ doc }: { doc: Pick<EngineeringDocument, "params" | "tables"> }) {
  return (
    <div data-cae-model className="mt-3">
      {doc.params.length === 0 && doc.tables.length === 0 && <p className="text-sm text-muted">{t("Сводки по модели в файле не нашлось")}</p>}
      <dl className="grid grid-cols-1 text-sm sm:grid-cols-2 sm:gap-x-6">
        {doc.params.map((p, i) => {
          const value = typeof p.value === "number" ? formatNumber(p.value) : typeof p.value === "boolean" ? (p.value ? t("да") : t("нет")) : p.value;
          return (
            <div key={p.value_id ?? i} data-cae-param className="flex justify-between gap-4 border-b border-line/70 py-1.5" title={refText(p.ref) || undefined}>
              <dt className="min-w-0 text-muted [overflow-wrap:anywhere]">{t(p.label_raw)}</dt>
              <dd className="min-w-0 text-right tabular-nums text-ink [overflow-wrap:anywhere]">{value}{p.unit ? ` ${p.unit}` : ""}</dd>
            </div>
          );
        })}
      </dl>
      {doc.tables.map((table, i) => <TableView key={i} table={table} limit={ROWS} />)}
    </div>
  );
}
