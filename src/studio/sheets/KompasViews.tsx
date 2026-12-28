import { useEffect, useState } from "react";
import { FileImage, Loader2 } from "lucide-react";
import { FullscreenImage } from "../../components/Fullscreen";
import { fetchBinary } from "../formats";
import { getLang, t } from "../../i18n/i18n";
import type { DocTable, EngineeringDocument } from "../../types/apiTypes/UserFilesTypes";

// КОМПАС в режиме «Лист» (С1): листа с рамками нет. .cdw/.frw — миниатюра из файла (GET /user-files/{id}/thumbnail,
// PNG, есть у контейнеров v18+), .spw — таблица «Спецификация» из GET /document; столбец «Раздел» (если сервер его
// прислал) — заголовки разделов «Детали», «Стандартные изделия», как в спецификации.

const SECTION = "Раздел";
/** Значение ячейки — как в файле: позиции и количество без разрядов, дробь — с запятой на русском */
const cell = (v: DocTable["rows"][number][number]) =>
  v == null || v === "" ? "—" : typeof v === "number" && getLang() === "ru" ? String(v).replace(".", ",") : String(v);

export function KompasThumbnail({ fileId, has }: { fileId: string; has: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(!has);

  useEffect(() => {
    if (!has) return;
    let alive = true;
    let objectUrl: string | null = null;
    fetchBinary(`/user-files/${encodeURIComponent(fileId)}/thumbnail`)
      .then((buf) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(new Blob([buf], { type: "image/png" }));
        setUrl(objectUrl);
      })
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId, has]);

  if (missing) {
    return (
      <div data-kompas-thumb="missing" className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl bg-panel px-6 text-center ring-1 ring-line/70">
        <FileImage aria-hidden="true" className="h-7 w-7 text-muted" strokeWidth={1.6} />
        <p className="text-sm font-medium text-ink">{t("Миниатюры в файле нет")}</p>
        <p className="max-w-sm text-xs text-muted">{t("Лист КОМПАС без КОМПАС не рисуем. Значения из файла — списком, со ссылкой на место в файле.")}</p>
      </div>
    );
  }
  return (
    <figure data-kompas-thumb={url ? "ok" : "loading"} className="flex min-h-[220px] flex-1 flex-col gap-1.5">
      <FullscreenImage tone="white" className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-white p-3 ring-1 ring-line">
        {url
          ? <img src={url} alt={t("Миниатюра чертежа из файла")} className="max-h-full max-w-full select-none object-contain" draggable={false} />
          : <p role="status" className="flex items-center gap-2 text-sm text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t("Загружаем миниатюру…")}</p>}
      </FullscreenImage>
      <figcaption className="text-[11px] text-muted" data-kompas-thumb-caption>{t("Миниатюра, сохранённая в файле КОМПАС: без рамок значений и в низком разрешении")}</figcaption>
    </figure>
  );
}

/** Переносятся только тексты по словам; обозначения, форматы и числа — нет: таблица прокручивается вбок */
const WRAP = new Set(["Наименование", "Примечание"]);

export function SpecTable({ doc, loading, failed }: { doc: EngineeringDocument | undefined; loading: boolean; failed: boolean }) {
  if (loading) return <p role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t("Загружаем спецификацию…")}</p>;
  const table = doc?.tables.find((x) => x.title === "Спецификация");
  if (failed || !table || !table.rows.length) {
    return (
      <div data-spec="empty" className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl bg-panel px-6 text-center ring-1 ring-line/70">
        <p className="text-sm font-medium text-ink">{failed ? t("Не удалось загрузить спецификацию") : t("Строк спецификации в файле не нашлось")}</p>
      </div>
    );
  }
  const sectionCol = table.header.indexOf(SECTION);
  const cols = table.header.map((_, i) => i).filter((i) => i !== sectionCol);
  // Подряд идущие строки одного раздела — под одним заголовком
  const blocks: { section: string | null; rows: DocTable["rows"] }[] = [];
  for (const row of table.rows) {
    const section = sectionCol >= 0 ? (row[sectionCol] == null ? null : String(row[sectionCol])) : null;
    const last = blocks[blocks.length - 1];
    if (last && last.section === section) last.rows.push(row);
    else blocks.push({ section, rows: [row] });
  }
  return (
    <figure data-spec={sectionCol >= 0 ? "sections" : "flat"} className="flex min-h-0 flex-1 flex-col gap-1">
      <figcaption className="text-xs font-medium text-ink-2">{t("Спецификация")} · {t("строк: {n}", { n: table.rows.length })}</figcaption>
      <div className="thin-scroll min-h-0 flex-1 overflow-auto rounded-2xl ring-1 ring-line" tabIndex={0} role="region" aria-label={t("Спецификация")}>
        <table className="min-w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-panel-2 text-ink-2">
            <tr>{cols.map((i) => <th key={i} scope="col" className="whitespace-nowrap px-2 py-1.5 font-medium">{t(table.header[i])}</th>)}</tr>
          </thead>
          {blocks.map((b, bi) => (
            <tbody key={bi} data-spec-section={b.section ?? ""}>
              {b.section && (
                <tr className="border-t border-line bg-panel">
                  <th scope="colgroup" colSpan={cols.length} className="px-2 py-1 text-left text-xs font-medium text-ink"><span className="sticky left-2">{b.section}</span></th>
                </tr>
              )}
              {b.rows.map((row, r) => (
                <tr key={r} className="border-t border-line/70 text-ink">
                  {cols.map((c) => <td key={c} className={`px-2 py-1 align-top ${WRAP.has(table.header[c]) ? "min-w-[14rem]" : "whitespace-nowrap"}`}>{cell(row[c])}</td>)}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </figure>
  );
}
