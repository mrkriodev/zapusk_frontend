import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { t } from "../i18n/i18n";
import JsonLd from "../seo/JsonLd";
import { breadcrumbLd, type Crumb } from "../seo/breadcrumbs";

/**
 * Видимая навигационная цепочка. С ld — ещё и BreadcrumbList в JSON-LD с теми же названиями (prerender сохраняет его
 * в статическом HTML). Названия — ключи t(): в разметке и в JSON-LD одно и то же, на языке страницы.
 */
export default function Breadcrumbs({ items, ld = false, className = "" }: { items: Crumb[]; ld?: boolean; className?: string }) {
  const named = items.map((c) => ({ ...c, name: t(c.name) }));
  return (
    <>
      {ld && <JsonLd id="breadcrumbs" data={breadcrumbLd(named)} />}
      <nav aria-label={t("Навигационная цепочка")} data-testid="breadcrumbs" className={`text-sm text-muted ${className}`}>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          {named.map((c, i) => (
            <li key={c.path} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden />}
              {i < named.length - 1
                ? <Link to={c.path} className="hover:text-ink hover:underline">{c.name}</Link>
                : <span aria-current="page" className="truncate text-ink-2">{c.name}</span>}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
