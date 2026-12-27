import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import StlViewerModal, { type StlViewerDownload } from "../viewer/StlViewerModal";
import type { ParsedModel } from "../viewer/useStlViewer";
import { fetchStl } from "../viewer/stlSource";
import { parseStl } from "../viewer/stlScene";
import { useGetCadVersionsQuery } from "../api/repository/CadApi";
import { previewMeshPath, useStudioAccess } from "./access";
import { ApiError, FORMAT_NAME, fetchBinary, isUpload, versionFormats, type StudioFormat } from "./formats";
import { t } from "../i18n/i18n";

export type { StudioFormat } from "./formats";
export type StudioViewerProps = {
  conversationId: string;
  version: number;
  title: string;
  onClose: () => void;
  /** Кнопки скачивания файлов версии; на FREE (T118) скрыты в любом случае */
  canDownload?: boolean;
};

/** Пока конвертер приёма строит сетку (409 mesh_not_ready), спрашиваем снова раз в 5 с. */
const MESH_RETRY_MS = 5000;

/**
 * Окно Студии над общим просмотрщиком (src/viewer): выбор формата, подпись источника и кнопки скачивания по тарифу.
 * 3MF (T122) читается three.js 3MFLoader из отдельного чанка. STEP (T123) — по облегчённой сетке той же версии:
 * у элементов ядра она из STL, у загруженного STEP — от конвертера приёма (12.9). На FREE — всегда облегчённая сетка.
 */
export default function StudioViewer({ conversationId, version, title, onClose, canDownload = false }: StudioViewerProps) {
  const access = useStudioAccess();
  const { data, isLoading } = useGetCadVersionsQuery(conversationId);
  const cad = data?.items.find((item) => item.version === version);
  const formats = versionFormats(cad);
  const upload = isUpload(cad);
  const [picked, setPicked] = useState<StudioFormat | null>(null);
  const format: StudioFormat = picked && formats.includes(picked) ? picked : upload && formats.includes("step") ? "step" : formats[0];
  const [mesh, setMesh] = useState<"ok" | "not_ready" | "failed">("ok");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (mesh !== "not_ready") return;
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), MESH_RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [mesh, attempt]);

  const viaMesh = access.lightweight || format === "step" || upload;
  const load = async (): Promise<ArrayBuffer> => {
    try {
      const buf = viaMesh
        ? await fetchBinary(previewMeshPath(conversationId, version))
        : format === "3mf"
          ? await fetchBinary(`/conversations/${encodeURIComponent(conversationId)}/cad/${version}/download?format=3mf`)
          : await fetchStl(conversationId, version);
      setMesh("ok");
      return buf;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setMesh(error.code === "mesh_not_ready" ? "not_ready" : "failed");
        // Окно просмотра остаётся в «загрузке», поверх — наше объяснение; повтор — новым attempt
        return new Promise<ArrayBuffer>(() => {});
      }
      throw error;
    }
  };
  const parse = async (buf: ArrayBuffer): Promise<ParsedModel> => {
    if (format === "3mf" && !viaMesh) return (await import("./threeMf")).parse3mf(buf);
    return parseStl(buf);
  };

  const label = access.lightweight || viaMesh
    ? format === "step"
      ? t(upload ? "Загруженный STEP · облегчённая сетка · версия v{version}" : "STEP · облегчённая сетка · версия модели v{version}", { version })
      : t("Облегчённая сетка · версия модели v{version}", { version })
    : t("{format} · версия модели v{version}", { format: FORMAT_NAME[format], version });
  const downloads: StlViewerDownload[] =
    canDownload && access.canDownload ? formats.map((f) => ({ label: t("Скачать {format}", { format: FORMAT_NAME[f] }), target: { conversationId, version, format: f, fileName: `${title}_v${version}.${f}` } })) : [];
  const chip = "pointer-events-auto rounded-full px-3 py-1 text-xs font-medium transition-colors";
  const showChips = !access.lightweight && formats.length > 1;

  // Ждём список версий, чтобы сразу открыть нужный формат (загруженный STEP) и не качать STL зря
  if (isLoading) return <div className="fixed inset-0 z-[70] bg-black/45" />;

  return (
    <StlViewerModal key={`${format}:${access.lightweight}:${attempt}`} conversationId={conversationId} version={version} title={title} onClose={onClose}
      load={load} parse={parse} formatLabel={label} downloads={downloads}>
      {showChips && (
        <div role="group" aria-label={t("Формат модели")} className="pointer-events-none absolute left-3 top-3 z-10 flex gap-1 rounded-full bg-card/90 p-1 shadow-sm ring-1 ring-line/70">
          {formats.map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => { setMesh("ok"); setPicked(f); }}
              className={`${chip} ${format === f ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "text-ink-2 hover:bg-panel-2"}`}>
              {FORMAT_NAME[f]}
            </button>
          ))}
        </div>
      )}
      {format === "step" && mesh === "ok" && (
        <p className={`pointer-events-none absolute left-3 z-10 max-w-[calc(100%-1.5rem)] rounded-full bg-card/90 px-3 py-1 text-xs text-ink-2 shadow-sm ring-1 ring-line/70 ${showChips ? "top-14" : "top-3"}`}>
          {upload ? t("Исходный STEP хранится как есть; показана сетка конвертера приёма") : t("STEP показан по облегчённой сетке")}
        </p>
      )}
      {mesh !== "ok" && (
        <div role="status" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] p-6 text-center text-sm">
          {mesh === "not_ready" ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin text-muted" />
              <span className="text-ink">{t("Сетка для просмотра ещё строится")}</span>
              <span className="text-xs text-muted">{t("Окно обновится само, когда она будет готова")}</span>
            </>
          ) : (
            <>
              <span className="text-danger">{t("Не удалось построить сетку для просмотра")}</span>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
            </>
          )}
        </div>
      )}
    </StlViewerModal>
  );
}
