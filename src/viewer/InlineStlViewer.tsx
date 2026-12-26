import { useRef } from "react";
import { Grid3x3, Loader2, RotateCcw } from "lucide-react";
import { authHeaders } from "../api/authHeaders";
import { getLocale, t } from "../i18n/i18n";
import { smoothNormals } from "./smoothNormals";
import { parseStl } from "./stlScene";
import { useStlViewer } from "./useStlViewer";

type Props = { url: string; label: string; note?: string; fallbackImage?: string | null };

const fmt = (n: number) => n.toLocaleString(getLocale(), { maximumFractionDigits: n < 10 ? 2 : 1 });

async function fetchUrl(url: string) {
  const res = await fetch(url, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`STL ${res.status}`);
  return res.arrayBuffer();
}

function parsePreview(data: ArrayBuffer) {
  const model = parseStl(data);
  smoothNormals(model.geometry);
  return model;
}

/** 3D-просмотр в карточке Моделплейса: облегчённая сетка по ссылке, без скачивания. */
export default function InlineStlViewer({ url, label, note, fallbackImage }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const { status, info, wire, setWire, reset, retry } = useStlViewer(mountRef, () => fetchUrl(url), url, { parse: parsePreview });
  const toolBase = "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 transition-colors disabled:opacity-50";
  const tool = `${toolBase} bg-card text-ink ring-line hover:bg-panel-3`;
  const toolOn = `${toolBase} bg-accent-soft text-accent-text ring-accent/40`;

  return (
    <div className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
      <div className="relative aspect-[4/3] bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] sm:aspect-[16/10]">
        <div ref={mountRef} className="absolute inset-0" role="img" aria-label={label} />
        {status === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="h-6 w-6 animate-spin" />
            {t("Загрузка модели…")}
          </div>
        )}
        {status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted">
            {fallbackImage ? <img src={fallbackImage} alt={label} className="absolute inset-0 h-full w-full object-contain p-4" /> : null}
            <span className="relative rounded-full bg-card/90 px-3 py-1">{t("3D-превью пока недоступно")}</span>
            <button type="button" onClick={retry} className="relative rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
          </div>
        )}
        {note && (
          <p className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-1.5rem)] rounded-full bg-card/90 px-3 py-1 text-xs font-medium text-ink-2 shadow-sm ring-1 ring-line/70">
            {note}
          </p>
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
