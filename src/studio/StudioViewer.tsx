import { useState } from "react";
import StlViewerModal, { type StlViewerDownload } from "../viewer/StlViewerModal";
import type { ParsedModel } from "../viewer/useStlViewer";
import { fetchStl } from "../viewer/stlSource";
import { parseStl } from "../viewer/stlScene";
import { useGetCadVersionsQuery } from "../api/repository/CadApi";
import { FORMAT_NAME, fetchBinary, versionFormats, type StudioFormat } from "./formats";
import { previewMeshPath, useStudioAccess } from "./access";
import { t } from "../i18n/i18n";

export type { StudioFormat } from "./formats";
export type StudioViewerProps = {
  conversationId: string;
  version: number;
  title: string;
  onClose: () => void;
  /** Скачать файл версии; не задан — кнопок нет. На FREE (T118) кнопки скрыты в любом случае. */
  onDownload?: (format: StudioFormat) => void;
};

/**
 * Окно Студии над общим просмотрщиком (src/viewer): выбор формата, подпись источника и кнопки скачивания по тарифу.
 * 3MF (T122) читается three.js 3MFLoader из отдельного чанка; на FREE вместо файла — облегчённая сетка.
 */
export default function StudioViewer({ conversationId, version, title, onClose, onDownload }: StudioViewerProps) {
  const access = useStudioAccess();
  const { data } = useGetCadVersionsQuery(conversationId);
  const cad = data?.items.find((item) => item.version === version);
  const formats = versionFormats(cad);
  const [format, setFormat] = useState<StudioFormat>("stl");

  const load = (): Promise<ArrayBuffer> => {
    if (access.lightweight) return fetchBinary(previewMeshPath(conversationId, version));
    if (format === "3mf") return fetchBinary(`/conversations/${encodeURIComponent(conversationId)}/cad/${version}/download?format=3mf`);
    return fetchStl(conversationId, version);
  };
  const parse = async (buf: ArrayBuffer): Promise<ParsedModel> => {
    if (format === "3mf" && !access.lightweight) return (await import("./threeMf")).parse3mf(buf);
    return parseStl(buf);
  };

  const label = access.lightweight
    ? t("Облегчённая сетка · версия модели v{version}", { version })
    : t("{format} · версия модели v{version}", { format: FORMAT_NAME[format], version });
  const downloads: StlViewerDownload[] =
    onDownload && access.canDownload ? formats.map((f) => ({ label: t("Скачать {format}", { format: FORMAT_NAME[f] }), onClick: () => onDownload(f) })) : [];
  const chip = "pointer-events-auto rounded-full px-3 py-1 text-xs font-medium transition-colors";

  return (
    <StlViewerModal key={`${format}:${access.lightweight}`} conversationId={conversationId} version={version} title={title} onClose={onClose}
      load={load} parse={parse} formatLabel={label} downloads={downloads}>
      {!access.lightweight && formats.length > 1 && (
        <div role="group" aria-label={t("Формат модели")} className="pointer-events-none absolute left-3 top-3 z-10 flex gap-1 rounded-full bg-card/90 p-1 shadow-sm ring-1 ring-line/70">
          {formats.map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}
              className={`${chip} ${format === f ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "text-ink-2 hover:bg-panel-2"}`}>
              {FORMAT_NAME[f]}
            </button>
          ))}
        </div>
      )}
    </StlViewerModal>
  );
}
