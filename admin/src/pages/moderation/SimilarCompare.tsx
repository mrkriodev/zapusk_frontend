import { Suspense, useState } from "react";
import { lazyChunk } from "../../../../src/utils/lazyChunk";
import { Link } from "react-router-dom";
import { Copy, Shapes } from "lucide-react";
import { apiPath } from "../../api";
import type { ListingDetail, SimilarListing } from "../../types";
import { Badge, Card, Spinner } from "../../components/ui";
import { ListingStatusBadge } from "../Moderation";

const StlPreview = lazyChunk(() => import("../../components/StlPreview"));

const withPreview = (url: string) => {
  const base = apiPath(url);
  return /[?&]purpose=/.test(base) ? base : `${base}${base.includes("?") ? "&" : "?"}purpose=preview`;
};

/** Совпадение: доля 0..1 или проценты, «exact», либо объект с max_diff/kind. */
function matchText(x: SimilarListing): { text: string; exact: boolean } {
  const m = x.match;
  if (m === "shape" && typeof x.max_diff_pct === "number")
    return { text: `отличие формы до ${x.max_diff_pct.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} %`, exact: false };
  if (m === "shape") return { text: "похожая форма", exact: false };
  if (m === "exact" || (typeof m === "object" && m && (m as { kind?: string }).kind === "exact")) return { text: "та же геометрия", exact: true };
  if (typeof m === "number") return { text: `совпадение ${Math.round(m <= 1 ? m * 100 : m)} %`, exact: m >= 1 || m >= 100 };
  if (typeof m === "string") return { text: m, exact: false };
  if (m && typeof m === "object") {
    const o = m as Record<string, unknown>;
    const share = typeof o.score === "number" ? o.score : typeof o.similarity === "number" ? o.similarity : null;
    if (share !== null) return { text: `совпадение ${Math.round(share <= 1 ? share * 100 : share)} %`, exact: false };
    const diff = typeof o.max_diff === "number" ? o.max_diff : typeof o.max_diff_pct === "number" ? o.max_diff_pct / 100 : null;
    if (diff !== null) return { text: `отличие формы до ${(diff * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} %`, exact: diff === 0 };
  }
  return { text: "похожая форма", exact: false };
}

export default function SimilarCompare({ l, currentPath }: { l: ListingDetail; currentPath: string }) {
  const items = l.similar ?? [];
  const [sel, setSel] = useState<string | null>(items[0]?.listing_id ?? null);
  if (!items.length) return null;
  const s = items.find((x) => x.listing_id === sel) ?? items[0];
  const m = matchText(s);

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-1.5">
          <Shapes className="h-4 w-4 text-muted" /> Похожие модели ({items.length})
        </span>
      }
      actions={<span className="text-xs text-muted">просмотр пишется в журнал</span>}
    >
      <div role="radiogroup" aria-label="Похожая заявка для сравнения" className="mb-4 flex flex-wrap gap-2">
        {items.map((x) => {
          const mt = matchText(x);
          const active = x.listing_id === s.listing_id;
          return (
            <button
              key={x.listing_id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSel(x.listing_id)}
              className={`min-w-0 max-w-full rounded-xl border px-3 py-2 text-left transition-colors sm:max-w-[320px] ${active ? "border-accent bg-accent-soft/40 ring-2 ring-accent/20" : "border-line bg-card hover:bg-panel"}`}
            >
              <div className="truncate text-sm font-medium text-ink">{x.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <span className="truncate">{x.author.name || x.author.email}</span>
                <span>· v{x.version}</span>
                <Badge tone={mt.exact ? "danger" : "warning"}>{mt.text}</Badge>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-2 min-w-0 text-sm">
            <div className="flex min-h-6 flex-wrap items-center gap-2">
              <Badge tone="accent">Эта заявка</Badge>
              <span className="text-muted">v{l.current.version}</span>
              <ListingStatusBadge status={l.status} />
            </div>
            <div className="mt-1 truncate font-medium text-ink" title={l.current.title}>{l.current.title}</div>
          </div>
          <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
            <StlPreview compact path={currentPath} label={`3D-просмотр: эта заявка, v${l.current.version}`} />
          </Suspense>
          <div className="mt-2 truncate text-xs text-muted">Автор: {l.author.email}</div>
        </div>
        <div className="min-w-0">
          <div className="mb-2 min-w-0 text-sm">
            <div className="flex min-h-6 flex-wrap items-center gap-2">
              <Badge tone={m.exact ? "danger" : "warning"}>
                {m.exact && <Copy className="mr-0.5 h-3 w-3" />} {m.text}
              </Badge>
              <span className="text-muted">v{s.version}</span>
              <ListingStatusBadge status={s.status} />
            </div>
            <Link to={`/moderation/${s.listing_id}`} title={`Открыть заявку «${s.title}»`} className="mt-1 block truncate font-medium text-ink hover:text-accent-text">{s.title}</Link>
          </div>
          {s.preview_url ? (
            <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
              <StlPreview key={s.listing_id} compact path={withPreview(s.preview_url)} label={`3D-просмотр: похожая заявка «${s.title}», v${s.version}`} />
            </Suspense>
          ) : (
            <div className="flex h-[280px] items-center justify-center rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted sm:h-[320px]">
              Модель похожей заявки недоступна для просмотра
            </div>
          )}
          <div className="mt-2 truncate text-xs text-muted">Автор: {s.author.email}</div>
        </div>
      </div>
    </Card>
  );
}
