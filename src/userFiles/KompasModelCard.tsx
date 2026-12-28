import { Info } from "lucide-react";
import type { DocModel3d, UserFile } from "../types/apiTypes/UserFilesTypes";
import { t } from "../i18n/i18n";
import { FullscreenImage } from "../components/Fullscreen";
import { useThumbnailUrl } from "./fileBlob";
import { modelHints, parasolidRows } from "./parasolidLabels";
import { formatNumber } from "./texts";

/** Масса — четыре значащие цифры: у мелкой детали 0,0004 кг не превращается в ноль */
const mass = (kg: number) => formatNumber(Number(kg.toPrecision(4)));

function Picture({ file }: { file: UserFile }) {
  const { url, failed } = useThumbnailUrl(file);
  // Фон всегда белый: САПР сохраняют картинку на белом
  return (
    <div data-model-picture={url ? "ready" : failed ? "failed" : "loading"} aria-busy={!url && !failed ? true : undefined}
      className={`flex w-full shrink-0 items-center justify-center overflow-hidden rounded-xl p-2 ring-1 ring-line sm:h-44 sm:w-52 ${failed ? "" : "h-44"} ${url ? "bg-white" : "bg-panel-2"}`}>
      {url && <FullscreenImage tone="white" className="flex h-full w-full items-center justify-center"><img src={url} alt={t("Картинка из файла «{name}»", { name: file.name })} title={t("Картинка сохранена в самом файле")} className="max-h-full max-w-full object-contain" /></FullscreenImage>}
      {failed && <p role="status" className="text-center text-xs text-muted">{t("Не удалось загрузить картинку из файла")}</p>}
    </div>
  );
}

/** Файл САПР без чтения геометрии (КОМПАС, NX, SolidWorks, T-FLEX): свойства, картинка из файла и состав сборки. Только показ — в расчёт отсюда ничего не переносится. */
export function KompasModelCard({ model, file }: { model: DocModel3d; file?: UserFile }) {
  const rows: [string, string][] = [];
  if (model.designation) rows.push([t("Обозначение"), model.designation]);
  if (model.name) rows.push([t("Наименование"), model.name]);
  if (model.material) rows.push([t("Материал"), model.material]);
  if (model.mass_kg != null) rows.push([t("Масса"), `${mass(model.mass_kg)} ${t("кг")}`]);
  const empty = rows.length === 0;
  // Чертёж или файл T-FLEX: деталь это или сборка, из файла не узнать — строки нет
  if (model.is_assembly != null) rows.unshift([t("Тип модели"), model.is_assembly ? t("Сборка") : t("Деталь")]);
  // Parasolid: свойств детали в файле нет, есть сведения о самом файле
  const source = model.source?.format === "parasolid" ? model.source : null;
  if (source) rows.push(...parasolidRows(source));
  const hints = modelHints(model);
  const parts = model.composition ?? [];
  return (
    <div data-kompas-model className="mt-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        {file?.has_thumbnail && <Picture file={file} />}
        <div className="min-w-0 flex-1">
          <dl className="divide-y divide-line/70 text-sm">
            {rows.map(([name, value]) => (
              <div key={name} className="flex justify-between gap-4 py-1.5">
                <dt className="shrink-0 text-muted">{name}</dt><dd className="min-w-0 text-right text-ink [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
          {empty && <p className="mt-2 text-sm text-muted">{source ? t("Обозначение, материал и масса не определены") : t("Свойства в файле не заполнены")}</p>}
          {hints.map((hint) => (
            <p key={hint.code} data-model-hint={hint.code} className="mt-2 flex items-start gap-1.5 text-[13px] text-ink-2">
              <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><span className="min-w-0">{hint.text}</span>
            </p>
          ))}
        </div>
      </div>
      {parts.length > 0 && (
        <figure className="mt-4" data-model-composition>
          <figcaption className="text-[13px] font-medium text-ink">{t("Состав сборки")} · {parts.length}</figcaption>
          <div tabIndex={0} role="region" aria-label={t("Состав сборки")} className="mt-1 max-h-80 overflow-auto rounded-lg ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-panel-2 text-ink-2">
                <tr>
                  <th scope="col" className="px-2 py-1.5 font-medium">{t("Обозначение")}</th>
                  <th scope="col" className="px-2 py-1.5 font-medium">{t("Наименование")}</th>
                  <th scope="col" className="whitespace-nowrap px-2 py-1.5 text-right font-medium">{t("Кол-во")}</th>
                  <th scope="col" className="whitespace-nowrap px-2 py-1.5 text-right font-medium">{t("Масса, кг")}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p, i) => (
                  <tr key={i} className="border-t border-line/70 align-top text-ink">
                    <td className="min-w-28 px-2 py-1.5 [overflow-wrap:anywhere]">{p.designation || "—"}</td>
                    <td className="min-w-28 px-2 py-1.5 [overflow-wrap:anywhere]">{p.name || "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.quantity != null ? formatNumber(p.quantity) : "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.mass_kg != null ? mass(p.mass_kg) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {model.composition_truncated && <p data-composition-truncated className="mt-1 text-xs text-muted">{t("Показаны не все позиции: состав в файле длиннее")}</p>}
        </figure>
      )}
    </div>
  );
}
