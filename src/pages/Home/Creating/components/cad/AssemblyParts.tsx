import { useId, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { useGetCadCompositionQuery } from "../../../../../api/repository/CadApi";
import CadDownloadButton from "../../../../../cadDownload/CadDownloadButton";
import type { CadTarget } from "../../../../../cadDownload/cadDownloads";
import { getLang, t } from "../../../../../i18n/i18n";
import type { CadCompositionNode } from "../../../../../types/apiTypes/CadTypes";

/** Части сборки systems; названия, которых нет в реестре сервера (он отдаёт для них id) */
const PART_NAMES: Record<string, string> = {
  injector_head: "Форсуночная головка",
  inlet_flange: "Входной фланец",
  chamber: "Камера",
  cooling_jacket: "Рубашка охлаждения",
  fuel_head_header: "Коллектор горючего у головки",
  oxidizer_head_header: "Коллектор окислителя у головки",
  fuel_supply: "Подвод горючего",
  fuel_return: "Отвод горючего",
  fuel_valve: "Клапан горючего",
  oxidizer_supply: "Подвод окислителя",
  oxidizer_valve: "Клапан окислителя",
  stiffener_rings: "Кольца жёсткости",
  stiffening_ribs: "Рёбра жёсткости",
};

/** Режущие тела — инструмент, а не деталь; части ТНА и газогенератора сервер отдельно пока не отдаёт */
const TOOL = /^cooling_.*(grooves|bore|channels|collector)$/;
const CLOSED = /pump|turbine|impeller|^tna_|gas_generator/;

const partId = (node: CadCompositionNode) => node.id.replace(/^part:/, "");

/** «Детали» под версией: каждая часть сборки отдельным файлом, в своей системе координат (frame=part). */
export default function AssemblyParts({ conversationId, version }: { conversationId: string; version: number }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const { data, isFetching, isError, refetch } = useGetCadCompositionQuery({ conversationId, version }, { skip: !open });
  const built = (data?.nodes ?? []).flatMap((g) => g.children).filter((n) => n.files.step && !TOOL.test(partId(n)));
  const parts = built.filter((n) => !CLOSED.test(partId(n)));
  const old = data?.parts_prepared === false && parts.length > 0; // файлов отдельных деталей у версии нет
  const target = (id: string, name: string, format: "step" | "stl"): CadTarget => ({
    conversationId, version, format, ownName: true, partName: name, fileName: `${id}_v${version}.${format}`,
    path: `/conversations/${encodeURIComponent(conversationId)}/cad/${version}/components/${encodeURIComponent(id)}/download?format=${format}&frame=part&lang=${getLang()}`,
  });
  return (
    <div className="mt-2 basis-full">
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 rounded-full py-1 text-xs font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />{t("Детали по отдельности")}
      </button>
      <div id={listId} hidden={!open} className="text-xs">
        {isFetching && <p role="status" className="py-1 text-muted">{t("Загружаем список деталей…")}</p>}
        {!isFetching && isError && (
          <p role="alert" className="py-1 text-danger">{t("Не удалось загрузить список деталей.")}{" "}
            <button type="button" onClick={() => void refetch()} className="font-medium underline underline-offset-2">{t("Повторить")}</button></p>
        )}
        {!isFetching && data && parts.length === 0 && <p className="py-1 text-muted">{t("У этой версии нет отдельных деталей.")}</p>}
        {!isFetching && old && <p data-testid="parts-rebuild" className="py-1 text-muted">{data?.parts_rebuild === false
          ? t("Для этой модели отдельные детали не готовятся. Скачайте модель целиком.")
          : t("Пересоберите модель, чтобы скачать детали отдельно.")}</p>}
        {!isFetching && !old && parts.length > 0 && (
          <ul className="divide-y divide-line">
            {parts.map((node) => {
              const id = partId(node);
              const name = PART_NAMES[id] ? t(PART_NAMES[id]) : node.label;
              return (
                <li key={node.id} data-part={id} className="flex flex-wrap items-center gap-x-1.5 gap-y-1 py-1.5">
                  <span className="min-w-0 flex-1 break-words text-ink">{name}</span>
                  {(["step", "stl"] as const).map((format) => node.files[format] && (
                    <CadDownloadButton key={format} target={target(id, name, format)} ariaLabel={t("Скачать {format}: {part}", { format: format.toUpperCase(), part: name })}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2 py-1 font-medium text-ink ring-1 ring-line hover:bg-panel-2">
                      <Download aria-hidden="true" className="h-3 w-3" />{format.toUpperCase()}
                    </CadDownloadButton>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
        {!isFetching && !old && built.length > parts.length && <p className="py-1 text-muted">{t("Части насосного агрегата отдельно пока не отдаются.")}</p>}
      </div>
    </div>
  );
}
