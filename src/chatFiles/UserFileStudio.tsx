import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import StlViewerModal from "../viewer/StlViewerModal";
import { parseStl } from "../viewer/stlScene";
import { ApiError, fetchBinary } from "../studio/formats";
import { t } from "../i18n/i18n";

/** Пока подпроцесс чтения строит сетку (409 mesh_not_ready), спрашиваем снова */
const MESH_RETRY_MS = 3000;

/**
 * Файл пользователя в Студии (T184): облегчённая сетка из GET /user-files/{id}/preview-mesh — её строит подпроцесс
 * чтения (STEP, STL, OBJ, 3MF; до 200 000 треугольников, мм). Инструменты Студии относятся к версиям модели
 * Лаборатории, поэтому здесь только просмотр: вращение, масштаб, каркас и габариты.
 */
export default function UserFileStudio({ fileId, title, onClose, children }: { fileId: string; title: string; onClose: () => void; children?: ReactNode }) {
  const [mesh, setMesh] = useState<"ok" | "not_ready" | "missing">("ok");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (mesh !== "not_ready") return;
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), MESH_RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [mesh, attempt]);

  const load = async (): Promise<ArrayBuffer> => {
    try {
      const buf = await fetchBinary(`/user-files/${encodeURIComponent(fileId)}/preview-mesh`);
      setMesh("ok");
      return buf;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setMesh(error.status === 409 ? "not_ready" : "missing");
        return new Promise<ArrayBuffer>(() => {});
      }
      throw error;
    }
  };

  return (
    <StlViewerModal key={attempt} conversationId={`file:${fileId}`} version={0} title={title} onClose={onClose} noTools
      load={load} parse={async (buf) => parseStl(buf)} formatLabel={t("Ваш файл · облегчённая сетка")}>
      {mesh !== "ok" && (
        <div role="status" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] p-6 text-center text-sm">
          {mesh === "not_ready" ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin text-muted" />
              <span className="text-ink">{t("Сетка для просмотра ещё строится")}</span>
            </>
          ) : (
            <span className="max-w-sm text-ink">{t("Для этого файла нет сетки просмотра. Перечитайте его в «Моих файлах» — сетка построится заново")}</span>
          )}
        </div>
      )}
      {children}
    </StlViewerModal>
  );
}
