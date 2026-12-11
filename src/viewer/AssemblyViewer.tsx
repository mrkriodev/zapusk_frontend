import { useRef } from "react";
import { Grid3x3, Loader2, RotateCcw } from "lucide-react";
import { getLocale, t } from "../i18n/i18n";
import { useStlViewer } from "./useStlViewer";
import { buildAssembly, type ViewerPart } from "./assemblyScene";

type Props = {
  parts: ViewerPart[];
  /** ключ сцены: id сборки, revision и версии деталей — новая сборка геометрии только при их смене */
  sourceKey: string;
  label: string;
  onFailed: (partIds: string[]) => void;
};

const fmt = (n: number) => n.toLocaleString(getLocale(), { maximumFractionDigits: n < 10 ? 2 : 1 });
const noFile = () => Promise.resolve(new ArrayBuffer(0));

/** P3: 3D-превью сборки в общем просмотрщике — вращение, масштаб, каркас; без скачивания. Грузится отдельным файлом. */
export default function AssemblyViewer({ parts, sourceKey, label, onFailed }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const { status, info, wire, setWire, reset, retry } = useStlViewer(mountRef, noFile, sourceKey, { build: () => buildAssembly(parts, onFailed) });
  const toolBase = "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 transition-colors disabled:opacity-50";
  const tool = `${toolBase} bg-card text-ink ring-line hover:bg-panel-3`;
  const toolOn = `${toolBase} bg-accent-soft text-accent-text ring-accent/40`;

  return (
    <div data-testid="assembly-viewer" data-status={status} className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
      <div className="relative aspect-[4/3] bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] sm:aspect-[16/9]">
        <div ref={mountRef} className="absolute inset-0" role="img" aria-label={label} />
        {status === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="h-6 w-6 animate-spin" />
            {t("Загрузка модели…")}
          </div>
        )}
        {status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted">
            <span className="rounded-full bg-card/90 px-3 py-1">{t("3D-превью пока недоступно")}</span>
            <button type="button" onClick={retry} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5">
        {info ? (
          <dl className="mr-auto flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
            <div><dt className="inline text-muted">{t("Габариты")}: </dt><dd className="inline font-medium text-ink">{fmt(info.size.x)} × {fmt(info.size.y)} × {fmt(info.size.z)} {t("мм")}</dd></div>
            <div><dt className="inline text-muted">{t("Треугольников")}: </dt><dd className="inline font-medium text-ink">{info.triangles.toLocaleString(getLocale())}</dd></div>
          </dl>
        ) : (
          <span className="mr-auto" />
        )}
        <button type="button" className={tool} onClick={reset} disabled={status !== "ready"}>
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t("Исходный вид")}
        </button>
        <button type="button" className={wire ? toolOn : tool} aria-pressed={wire} onClick={() => setWire((w) => !w)} disabled={status !== "ready"}>
          <Grid3x3 className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t("Каркас")}
        </button>
      </div>
    </div>
  );
}
