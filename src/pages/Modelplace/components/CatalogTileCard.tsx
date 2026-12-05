import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bot, Box, Flame } from "lucide-react";
import { authorLabel, apiUrl, categoryLabel, fmtPrice, fmtSpec, licenseLabel, licenseTileLabel } from "../../../modelplace/catalog";
import { t } from "../../../i18n/i18n";
import { useHumanSpec } from "../../../modelplace/specLabels";
import type { CatalogTile } from "../../../types/apiTypes/ModelplaceTypes";

export function LreBadge({ className = "" }: { className?: string }) {
  return (
    <span title={t("Параметры жидкостного ракетного двигателя")} className={`inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning ${className}`}>
      <Flame className="h-3 w-3" strokeWidth={2} />
      {t("ЖРД")}
    </span>
  );
}

/** Плитка каталога: превью, название, ключевые характеристики, цена, лицензия, автор. */
export default function CatalogTileCard({ tile, preview = false, imageOverride, media }: { tile: CatalogTile; preview?: boolean; imageOverride?: string | null; media?: ReactNode }) {
  const img = imageOverride ?? apiUrl(tile.preview_png_url);
  const human = useHumanSpec();
  const body = (
    <>
      <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]">
        {media ?? (img ? (
          <img src={img} alt="" loading="lazy" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105" draggable={false} />
        ) : (
          <Box className="h-14 w-14 text-subtle" strokeWidth={1.2} />
        ))}
        {/* Категория и бейдж ЖРД в одной строке: длинные подписи (zh) сжимают категорию, а не наезжают друг на друга (S14) */}
        <div className="absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-1.5">
          <span className="min-w-0 truncate rounded-full bg-card/90 px-2.5 py-0.5 text-[11px] font-medium text-ink-2 ring-1 ring-line/70">{tile.category_label || categoryLabel(tile.category)}</span>
          {tile.lre_label && <LreBadge className="shrink-0" />}
        </div>
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-ink group-hover:text-accent-text">{tile.title || t("Без названия")}</h3>
        {tile.summary && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{tile.summary}</p>}
        {tile.key_specs?.length > 0 && (
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {tile.key_specs.slice(0, 4).map(human).map((s) => (
              <div key={`${s.key ?? s.label}`} className="min-w-0">
                <dt className="break-words text-muted">{s.label}</dt>
                <dd className="break-words font-medium tabular-nums text-ink">{fmtSpec(s)}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-auto pt-3">
          <div className="flex items-end justify-between gap-2 border-t border-line pt-3">
            <div className="min-w-0">
              <p className="break-words text-xs text-muted" title={licenseLabel(tile.license)}>{licenseTileLabel(tile.license)}</p>
              <p className="mt-0.5 flex min-w-0 items-start gap-1 text-xs text-ink-2">
                {tile.author?.is_agent && <Bot className="mt-px h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.8} />}
                <span className="min-w-0 break-words">{authorLabel(tile.author)}</span>
              </p>
            </div>
            <p className={`shrink-0 text-base font-semibold tabular-nums ${tile.price_rub > 0 ? "text-ink" : "text-success"}`}>{fmtPrice(tile.price_rub)}</p>
          </div>
        </div>
      </div>
    </>
  );
  const cls = "group flex h-full flex-col rounded-2xl bg-panel p-3 ring-1 ring-line/70 transition-shadow hover:shadow-[0_8px_24px_rgb(0_0_0/0.06)]";
  if (preview) return <div className={cls} aria-label={t("Предпросмотр плитки")}>{body}</div>;
  return (
    <Link to={`/modelplace/${encodeURIComponent(tile.id)}`} className={cls} aria-label={tile.title}>
      {body}
    </Link>
  );
}
